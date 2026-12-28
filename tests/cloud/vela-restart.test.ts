import assert from 'node:assert/strict';
import { it } from 'node:test';
import { OpenDesignModelGateway } from '../../src/services/opendesign-adapter.ts';
import type { VelaPrepareClient } from '../../src/services/vela-prepare.ts';
import { processMediaGenerateJob } from '../../src/workers/media-generate.ts';
import { createStatefulJobDb, JID, makeJobRow, SILENT_LOGGER, WID, type MutableJobRow } from './media-queue-test-helpers.ts';

const key = { idempotencyKey: 'attempt-3', fingerprint: 'b'.repeat(64) };
const receipt = { status: 'queued', taskId: 'accepted-task' };

function fixture(video = false) {
  const row = makeJobRow({ inputPayload: {
    __velaRoute: 'sdk',
    modality: video ? 'video' : 'image', mode: video ? 'text-to-video' : 'text-to-image',
    modelId: video ? 'clip' : 'picture', prompt: 'Sunrise', parameters: {}, assetName: 'Sunrise',
    externalWorkspaceId: 'workspace', appUserId: 'actor', amrWorkspaceMemberId: 'member',
    amrWorkspaceRole: 'member', requireSignupGrant: !video, __submitIdempotencyKey: key.idempotencyKey,
  } });
  const calls: string[] = [];
  const delays: number[] = [];
  let snapshot: MutableJobRow;
  const db = createStatefulJobDb({ row });
  const client: VelaPrepareClient = {
    async prepare(input) {
      calls.push('prepare');
      return { ...input, rule_version: '1' };
    },
    async submitPrepared(_prepared, controls) {
      await controls.onSubmissionKey!(key);
      calls.push('POST');
      snapshot = structuredClone(row);
      return receipt;
    },
    images: { async recover(sent, options) {
      calls.push('images.GET');
      assert.deepEqual(sent, { ...key, operation: 'generations' });
      assert.equal(options.headers['x-vela-require-signup-grant'], 'true');
      assert.equal(options.headers['X-OpenMotion-Job-Id'], JID);
      return receipt;
    } },
    videos: { async recover(sent, options) {
      calls.push('videos.GET');
      assert.deepEqual(sent, key);
      assert.equal(options.headers['x-vela-require-signup-grant'], undefined);
      return receipt;
    } },
  };
  let cancel = () => {};
  const run = (enabled = true, terminalBusy = false, canDelay = true) => {
    const gateway = new OpenDesignModelGateway({
      apiUrl: 'https://amr-api.open-design.ai', linkUrl: 'https://link.example.test',
      velaClient: () => {
        if (!enabled) throw new Error('SDK unavailable');
        return client;
      },
      fetcher: async () => { calls.push('raw HTTP'); assert.fail('Unexpected HTTP fallback'); },
    });
    gateway.pollTask = async (_ctx, input) => {
      calls.push('poll');
      assert.equal(row.remoteId, receipt.taskId);
      assert.equal(row.inputPayload.__velaSubmission, undefined);
      if (terminalBusy) return {
        remoteTaskId: input.remoteTaskId, status: 'failed',
        error: { code: 'provider_concurrency_exceeded', message: 'Busy', retryable: true },
      };
      return { remoteTaskId: input.remoteTaskId, status: 'running' };
    };
    return processMediaGenerateJob({
      db, storage: {} as never, gateway, workerId: 'worker', logger: SILENT_LOGGER,
      eventBus: { publish: async () => 1, subscribe: async (channel, callback) => { cancel = () => callback({}, channel); return async () => {}; } },
      ...(canDelay ? { delayJob: async (ms: number) => { delays.push(ms); } } : {}), staleClaimTimeoutMs: 60_000,
    }, 'generate_media', { jobId: JID, workspaceId: WID });
  };
  const interrupt = async () => {
    await run();
    assert.deepEqual(calls, ['prepare', 'POST', 'poll']);
    calls.length = 0;
    delays.length = 0;
    Object.assign(row, snapshot, { updatedAt: new Date(0) });
    assert.equal(row.stage, 'submitting');
    assert.equal(row.remoteId, null);
    assert.ok(row.claimToken);
    assert.equal((row.inputPayload.__velaSubmission as typeof key).fingerprint, key.fingerprint);
  };
  return { row, db, run, calls, delays, interrupt, client, cancel: () => cancel() };
}

for (const video of [false, true]) {
  it(`uses only a receipt GET then resumes polling after a ${video ? 'video' : 'grant image'} worker interruption`, async () => {
    const { row, run, calls, interrupt } = fixture(video);
    await interrupt();
    const previous = row.claimToken;
    const result = await run();
    assert.equal(result.state, 'polling');
    assert.deepEqual(calls, [video ? 'videos.GET' : 'images.GET', 'poll']);
    assert.notEqual(row.claimToken, previous);
    assert.equal(row.remoteId, receipt.taskId);
  });
}

it('does not dispatch the POST or GET if the submission checkpoint loses its lease', async () => {
  const { db, run, calls } = fixture();
  const update = db.update.bind(db);
  db.update = ((table: Parameters<typeof update>[0]) => ({
    set(patch: Record<string, unknown>) {
      if (patch.stage === 'submitting') return { where: () => ({ returning: async () => [] }) };
      return update(table).set(patch);
    },
  })) as typeof db.update;
  await assert.rejects(run(), { code: 'request_state_unknown' });
  assert.deepEqual(calls, ['prepare']);
});

for (const state of ['running', 'cancelling'] as const) {
  it(`defers early stalled wakeups for a ${state} submission without stealing its lease`, async () => {
    const { row, run, calls, delays, interrupt } = fixture();
    await interrupt();
    const previous = row.claimToken;
    const updatedAt = new Date(Date.now() - 10_000);
    Object.assign(row, { state, updatedAt });
    assert.equal((await run(true, false, false)).skipped, true);
    await Promise.all([run(), run()]);
    assert.equal(delays.length, 2);
    assert.ok(delays.every(ms => ms > 0 && ms <= 50_000));
    assert.deepEqual(calls, []);
    assert.equal(row.claimToken, previous);
    assert.equal(row.updatedAt, updatedAt);
    row.state = state === 'running' ? 'completed' : 'cancelled';
    row.claimToken = null;
    assert.equal((await run()).skipped, true);
    assert.deepEqual(calls, []);
  });
}

it('discards the old checkpoint when a confirmed terminal busy response rotates the submission key', async () => {
  const { row, run, calls, interrupt } = fixture();
  await interrupt();
  await run(true, true);
  assert.deepEqual(calls, ['images.GET', 'poll']);
  assert.equal(row.state, 'queued');
  assert.equal(row.remoteId, null);
  assert.equal(row.inputPayload.__velaSubmission, undefined);
  assert.ok(row.inputPayload.__submitIdempotencyKey);
  assert.notEqual(row.inputPayload.__submitIdempotencyKey, key.idempotencyKey);
});

for (const reason of [
  'workspace', 'actor', 'member', 'attempt', 'key', 'grant', 'nested', 'route', 'disabled', 'conflict', 'pending',
  'fingerprint', 'operation',
]) {
  it(`never re-submits after interruption with ${reason} change`, async () => {
    const { row, run, calls, interrupt, client } = fixture();
    await interrupt();
    const input = row.inputPayload;
    if (reason === 'fingerprint' || reason === 'operation') {
      const saved = input.__velaSubmission as Record<string, unknown>;
      saved[reason] = reason === 'operation' ? 'images.edits' : 'c'.repeat(64);
    }
    if (reason === 'workspace') input.externalWorkspaceId = 'other';
    if (reason === 'actor') input.appUserId = 'other';
    if (reason === 'member') input.amrWorkspaceMemberId = 'other';
    if (reason === 'attempt') input.attemptNo = 2;
    if (reason === 'key') input.__submitIdempotencyKey = 'new';
    if (reason === 'grant') input.requireSignupGrant = false;
    if (reason === 'route') delete input.__velaRoute;
    if (reason === 'nested') {
      input.parameters = { __velaSubmission: input.__velaSubmission };
      delete input.__velaSubmission;
    }
    client.images!.recover = async () => {
      calls.push('GET');
      if (reason === 'conflict') throw { status: 409 };
      return { ...receipt, status: 'pending' };
    };
    await assert.rejects(run(reason !== 'disabled'), { code: 'request_state_unknown' });
    assert.equal(row.errorCode, 'request_state_unknown');
    assert.equal(row.remoteId, null);
    assert.deepEqual(calls, ['conflict', 'pending'].includes(reason) ? ['GET'] : []);
  });
}

for (const failures of [1, 2, 4]) {
  it(`bounds receipt writes after ${failures} database failures without another paid request`, async () => {
    const { db, run, row, calls, delays } = fixture();
    let writes = 0;
    const update = db.update.bind(db);
    db.update = ((table: Parameters<typeof update>[0]) => ({
      set(patch: Record<string, unknown>) {
        if (patch.stage === 'submitted' && ++writes <= failures) {
          return { where: () => ({ returning: async () => { throw new Error('write interrupted'); } }) };
        }
        return update(table).set(patch);
      },
    })) as typeof db.update;
    await run();
    if (failures === 1) {
      assert.deepEqual(calls, ['prepare', 'POST', 'poll']);
      assert.equal(writes, 2);
      assert.equal(row.remoteId, receipt.taskId);
      return;
    }
    assert.deepEqual(calls, ['prepare', 'POST']);
    assert.deepEqual(delays, [60_000]);
    assert.ok(row.inputPayload.__velaSubmission);
    row.updatedAt = new Date(0);
    if (failures === 2) {
      await run();
      assert.deepEqual(calls, ['prepare', 'POST', 'images.GET', 'poll']);
      assert.equal(row.remoteId, receipt.taskId);
    } else {
      await assert.rejects(run(), /write interrupted/);
      assert.deepEqual(calls, ['prepare', 'POST', 'images.GET']);
      assert.equal(writes, 4);
      assert.deepEqual(delays, [60_000]);
      assert.ok(row.inputPayload.__velaSubmission);
      assert.equal(row.state, 'running');
    }
  });
}

for (const video of [false, true]) {
  const domain = video ? 'video' : 'image';
  for (const restart of [false, true]) {
    for (const status of [404, 409]) {
      it(`recovers a delayed ${domain} receipt after ${status} (restart=${restart}) without a second submission`, async () => {
        const { row, run, calls, interrupt, client } = fixture(video);
        if (restart) await interrupt();
        else client.submitPrepared = async (_request, controls) => {
          await controls.onSubmissionKey!(key);
          calls.push('POST');
          throw new TypeError('connection lost');
        };
        const seen: unknown[] = [];
        const recover = async (sent: typeof key) => {
          seen.push(sent);
          if (seen.length === 1) throw {
            status, code: domain + (status === 409 ? '_submission_pending' : '_submission_not_found'),
          };
          return receipt;
        };
        (video ? client.videos! : client.images!).recover = recover;
        assert.equal((await run()).state, 'polling');
        assert.deepEqual(seen, Array(2).fill(video ? key : { ...key, operation: 'generations' }));
        assert.deepEqual(calls, restart ? ['poll'] : ['prepare', 'POST', 'poll']);
        assert.equal(row.remoteId, receipt.taskId);
      });
    }
  }
}

for (const scenario of ['accepted', 'aborted', 'restart', 'not queued', 'unknown', 'lost lease']) {
  it(`preserves cancellation and the accepted receipt without generating assets (${scenario})`, async () => {
    const { row, db, run, client, calls, interrupt, cancel } = fixture();
    const update = db.update.bind(db);
    // Model the two state and lease predicates that the in-memory DB ignores.
    db.update = ((table: Parameters<typeof update>[0]) => ({
      set(patch: Record<string, unknown>) {
        if ((patch.stage === 'submitted' && row.state !== 'running') ||
            (patch.state === 'cancelled' && row.claimToken === 'other-worker')) {
          return { where: () => ({ returning: async () => [] }) };
        }
        return update(table).set(patch);
      },
    })) as typeof db.update;
    if (scenario === 'restart' || scenario === 'unknown') {
      await interrupt();
      row.state = 'cancelling';
      if (scenario === 'unknown') client.images!.recover = async () => { throw { status: 403 }; };
    } else {
      const submit = client.submitPrepared!;
      client.submitPrepared = async (request, controls) => {
        const result = await submit(request, controls);
        row.state = 'cancelling';
        if (scenario === 'lost lease') row.claimToken = 'other-worker';
        cancel();
        if (scenario === 'aborted') throw { code: 'aborted' };
        return result;
      };
    }
    client.images!.cancel = async (taskId, options) => {
      calls.push('DELETE');
      assert.equal(options.signal?.aborted, false);
      assert.equal(row.state, 'cancelled');
      assert.equal(row.remoteId, taskId);
      if (scenario === 'not queued') throw { status: 409 };
      return { taskId, status: 'cancelled' };
    };
    if (scenario === 'lost lease') {
      await assert.rejects(run(), /CLAIM_TOKEN_LOST/);
      assert.equal(row.state, 'cancelling');
      assert.equal(row.claimToken, 'other-worker');
      assert.equal(row.remoteId, null);
      assert.deepEqual(calls, ['prepare', 'POST']);
      return;
    }
    assert.equal((await run()).state, 'cancelled');
    assert.equal(row.state, 'cancelled');
    assert.equal(row.claimToken, null);
    assert.equal(row.remoteId, scenario === 'unknown' ? null : receipt.taskId);
    assert.equal(row.remoteTerminal, !['unknown', 'not queued'].includes(scenario));
    if (scenario === 'unknown') assert.equal(row.errorCode, 'request_state_unknown');
    assert.deepEqual(calls, [
      ...(['restart', 'unknown'].includes(scenario) ? [] : ['prepare', 'POST']),
      ...(['aborted', 'restart'].includes(scenario) ? ['images.GET'] : []),
      ...(scenario === 'unknown' ? [] : ['DELETE']),
    ]);
    assert.equal((await run()).skipped, true);
  });
}
