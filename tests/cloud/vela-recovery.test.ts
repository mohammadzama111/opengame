import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import type { GatewaySubmitInput } from '../../src/services/model-gateway.ts';
import { OpenDesignModelGateway } from '../../src/services/opendesign-adapter.ts';
import type { VelaPrepareClient } from '../../src/services/vela-prepare.ts';

const jobId = '12345678-1234-1234-1234-123456789012';
const key = { idempotencyKey: 'attempt-3', fingerprint: 'a'.repeat(64) };
const ctx = { mediaSdkEnabled: true, workspaceId: 'workspace', idempotencyKey: key.idempotencyKey };
const image: GatewaySubmitInput = {
  jobId, modelId: 'picture', modality: 'image', mode: 'text-to-image',
  prompt: 'Sunrise', parameters: {}, inputs: [], requireSignupGrant: true,
};
const video: GatewaySubmitInput = {
  ...image, modelId: 'clip', modality: 'video', mode: 'text-to-video', requireSignupGrant: false,
};
const receipt = { taskId: 'accepted-task', status: 'queued' };

function hasPrivateSdk() {
  try {
    createRequire(import.meta.url).resolve('@powerformer-internal/vela-sdk');
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'MODULE_NOT_FOUND') return false;
    throw error;
  }
}

for (const code of ['request_in_progress', 'request_state_unknown']) {
  it(`recovers the original video after HTTP 429 ${code} without resubmitting`, {
    skip: !hasPrivateSdk() && 'private SDK is optional in public source installs',
  }, async () => {
    const calls: string[] = [];
    let fingerprint: string | undefined;
    const gateway = new OpenDesignModelGateway({
      apiUrl: 'https://api.example.test', linkUrl: 'https://link.example.test', internalToken: 'fixture',
      fetcher: async (url, init) => {
        const { pathname, searchParams } = new URL(String(url));
        calls.push(`${init?.method} ${pathname}`);
        if (pathname === '/api/v1/media/prepare') {
          return Response.json({ ...JSON.parse(String(init?.body)), rule_version: 'v1' });
        }
        assert.equal(new Headers(init?.headers).get('idempotency-key'), ctx.idempotencyKey);
        if (init?.method === 'POST') return Response.json({ error: code }, { status: 429 });
        assert.ok(fingerprint);
        assert.equal(searchParams.get('fingerprint'), fingerprint);
        return Response.json({ task_id: receipt.taskId, status: receipt.status });
      },
    });
    const result = await gateway.submitTask({
      ...ctx, externalWorkspaceId: 'team', amrWorkspaceMemberId: 'member', amrWorkspaceRole: 'owner',
    }, video, async sent => {
      assert.equal(sent.idempotencyKey, ctx.idempotencyKey);
      fingerprint = sent.fingerprint;
    });
    assert.equal(result.remoteTaskId, receipt.taskId);
    assert.deepEqual(calls, [
      'POST /api/v1/media/prepare',
      'POST /api/v1/media/videos/tasks',
      'GET /api/v1/media/videos/tasks',
    ]);
  });
}

function gatewayFor(client: VelaPrepareClient) {
  return new OpenDesignModelGateway({
    apiUrl: 'https://amr-api.open-design.ai', linkUrl: 'https://link.example.test',
    clientSource: 'openmotion', velaClient: () => client,
    fetcher: async () => assert.fail('Unexpected fallback to direct HTTP'),
  });
}

const prepare: VelaPrepareClient['prepare'] = async input => ({ ...input, rule_version: 'v1' });

for (const [operation, input, error] of [
  ['generations', image, { code: 'network_error' }],
  ['edits', { ...image, inputs: [{ remoteAssetId: 'asset' }] }, { code: 'timeout' }],
  ['video', video, { code: 'request_in_progress', status: 409 }],
  ['video', video, { code: 'output_recovery_pending', status: 409 }],
] as const) {
  it(`recovers ${operation} after ${error.code} using the exact SDK key, grant and attribution`, async () => {
    const calls: unknown[] = [];
    const gateway = gatewayFor({
      prepare,
      async submitPrepared(_prepared, controls) {
        calls.push('submit');
        await controls.onSubmissionKey?.(key);
        throw Object.assign(new Error('lost receipt'), error);
      },
      images: { async recover(sent, options) { calls.push(['images', sent, options]); return receipt; } },
      videos: { async recover(sent, options) { calls.push(['videos', sent, options]); return receipt; } },
    });
    const signal = new AbortController().signal;
    assert.deepEqual(await gateway.submitTask({ ...ctx, signal }, input), { remoteTaskId: receipt.taskId });
    assert.deepEqual(calls, ['submit', [
      operation === 'video' ? 'videos' : 'images',
      operation === 'video' ? key : { ...key, operation },
      { signal, headers: {
        'X-Source-Product': 'openmotion', 'X-OpenMotion-Job-Id': jobId,
        ...(input.requireSignupGrant ? { 'x-vela-require-signup-grant': 'true' } : {}),
      } },
    ]]);
  });
}

for (const outcome of ['404', 'pending', 'invalid id', 'unavailable', 'wrong key', 'cancelled', 'busy', 'rejected']) {
  it(`keeps the original submission outcome without a second POST on ${outcome}`, async () => {
    const calls: string[] = [];
    const controller = new AbortController();
    const gateway = gatewayFor({
      prepare,
      async submitPrepared(_prepared, controls) {
        calls.push('submit');
        await controls.onSubmissionKey?.(outcome === 'wrong key' ? { ...key, idempotencyKey: 'other' } : key);
        if (outcome === 'cancelled') controller.abort();
        if (outcome === 'busy') throw Object.assign(new Error(), { status: 503, code: 'server_busy' });
        if (outcome === 'rejected') throw Object.assign(new Error(), { status: 400, code: 'invalid_request' });
        throw new Error('lost response');
      },
      videos: { async recover() {
        calls.push('recover');
        if (outcome === '404') throw Object.assign(new Error(), { status: 404 });
        if (outcome === 'pending') return { ...receipt, status: 'pending' };
        if (outcome === 'invalid id') return { ...receipt, taskId: '../bad' };
        throw new Error('lookup failed');
      } },
    });
    const refused = outcome === 'busy' || outcome === 'rejected';
    await assert.rejects(gateway.submitTask({ ...ctx, signal: controller.signal }, video), {
      code: refused ? (outcome === 'busy' ? 'server_busy' : 'invalid_request') : 'request_state_unknown',
      outcomeUnknown: !refused,
    });
    assert.deepEqual(calls, refused || outcome === 'wrong key' || outcome === 'cancelled' ? ['submit'] : ['submit', 'recover']);
  });
}

it('bounds receipt lookups and never retries a paid request when AMR stays pending', async () => {
  let submissions = 0;
  let reads = 0;
  const gateway = gatewayFor({
    prepare,
    async submitPrepared(_prepared, controls) {
      submissions++;
      await controls.onSubmissionKey?.(key);
      throw new TypeError('connection lost');
    },
    videos: { async recover() {
      reads++;
      throw { status: 409, code: 'video_submission_pending', retryAfterMs: 1 };
    } },
  });
  await assert.rejects(gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, video), { code: 'request_state_unknown' });
  assert.equal(submissions, 1);
  assert.equal(reads, 5);
});

it('does not retry before a Retry-After that exceeds the receipt budget', async () => {
  let reads = 0;
  const gateway = gatewayFor({
    prepare,
    async submitPrepared(_prepared, controls) {
      await controls.onSubmissionKey?.(key);
      throw new TypeError('connection lost');
    },
    videos: { async recover() {
      reads++;
      throw { status: 409, code: 'video_submission_pending', retryAfterMs: 60_000 };
    } },
  });
  await assert.rejects(gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, video), { code: 'request_state_unknown' });
  assert.equal(reads, 1);
});

it('cancels only the scoped queued video and checks the returned task ID', async () => {
  const calls: string[] = [];
  const gateway = new OpenDesignModelGateway({
    apiUrl: 'https://api.example.test', linkUrl: 'https://link.example.test', internalToken: 'fixture',
    fetcher: async (url, init) => {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('x-workspace-team-id'), 'team');
      assert.equal(headers.get('x-workspace-member-id'), 'member');
      assert.equal(headers.get('x-internal-token'), 'fixture');
      assert.equal(init?.redirect, 'error');
      calls.push(init?.method + ' ' + new URL(String(url)).pathname);
      return Response.json({ task_id: 'original', status: 'cancelled' });
    },
  });
  const scoped = {
    ...ctx, mediaSdkEnabled: true, externalWorkspaceId: 'team',
    amrWorkspaceMemberId: 'member', amrWorkspaceRole: 'member' as const,
  };
  const task = { modality: 'video' as const, remoteTaskId: 'original' };
  assert.equal(await gateway.cancelQueuedTask(ctx, task), false);
  assert.equal(await gateway.cancelQueuedTask({ ...scoped, mediaSdkEnabled: false }, task), false);
  assert.equal(await gateway.cancelQueuedTask({ ...scoped, amrWorkspaceMemberId: undefined }, task), false);
  assert.equal(await gateway.cancelQueuedTask(scoped, { ...task, remoteTaskId: '../bad' }), false);
  assert.equal(await gateway.cancelQueuedTask(scoped, task), true);
  assert.equal(await gateway.cancelQueuedTask(scoped, { ...task, remoteTaskId: 'other' }), false);
  assert.deepEqual(calls, ['DELETE /api/v1/media/videos/tasks/original', 'DELETE /api/v1/media/videos/tasks/other']);
});
