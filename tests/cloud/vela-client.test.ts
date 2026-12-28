import { amrMediaRolloutPath } from '../../gateway/amr-media-paths.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createVelaCloudClient, resolveDesignVelaRollout } from '../../src/services/vela-cloud-client.ts';
import type { GatewayCallContext } from '../../src/services/model-gateway.ts';

const options = {
  apiUrl: 'https://example.invalid',
  fetcher: fetch,
  timeoutMs: 4321,
  headers: (ctx: GatewayCallContext) => ({
    'x-internal-token': 'test-credential',
    'x-workspace-id': String(ctx.externalWorkspaceId),
    'x-member-id': String(ctx.amrWorkspaceMemberId),
  }),
};
const user = { workspaceId: 'local', externalWorkspaceId: 'wa', amrWorkspaceMemberId: 'ma', amrWorkspaceRole: 'member' } as const;

test('Vela clients isolate member credentials and disable paid submission retries', () => {
  const calls: unknown[] = [];
  const create = createVelaCloudClient(options, config => {
    assert.equal(config.auth.internalToken, 'test-credential');
    assert.equal(config.auth.kind, 'internal');
    assert.equal(config.idempotentRetries, false);
    assert.equal(config.timeouts.request, 4321);
    assert.equal(config.fetcher, fetch);
    calls.push(config.auth.headers);
    return {
      prepare: async input => ({ ...input, rule_version: '1' }),
      submitPrepared: async () => ({ taskId: 'task' }),
    };
  });
  const first = create(user);
  const second = create({ ...user, externalWorkspaceId: 'wb', amrWorkspaceMemberId: 'mb' });
  assert.notEqual(first, second);
  assert.deepEqual(calls, [
    { 'x-workspace-id': 'wa', 'x-member-id': 'ma' },
    { 'x-workspace-id': 'wb', 'x-member-id': 'mb' },
  ]);
});

test('Vela fails before creating a client without a member, role, workspace or token', () => {
  const fail = (): never => assert.fail('unexpected SDK call');
  const create = createVelaCloudClient(options, fail);
  for (const key of ['externalWorkspaceId', 'amrWorkspaceMemberId', 'amrWorkspaceRole']) {
    assert.throws(() => create({ ...user, [key]: null }), /authenticated workspace member/);
  }
  const noToken = createVelaCloudClient({ ...options, headers: () => ({}) }, fail);
  assert.throws(() => noToken(user), /authenticated workspace member/);
});

test('Vela rejects a package without prepared submission support', () => {
  const create = createVelaCloudClient(options, () => ({
    prepare: async input => ({ ...input, rule_version: '1' }),
  }));
  assert.throws(() => create(user), /must support prepare and submitPrepared/);
});

test('only explicit Design admission selects Vela, independently of the general rollout', async () => {
  for (const decision of [
    Object.create({ designEnabled: true }), null, undefined, [], 'true', {}, { enabled: true }, { enabled: true, designEnabled: false },
    { designEnabled: 'true' }, { designEnabled: 1 }, { data: { designEnabled: true } },
  ]) {
    assert.equal(await resolveDesignVelaRollout(user, options.apiUrl, async () => decision), false);
  }
  assert.equal(await resolveDesignVelaRollout(user, options.apiUrl, async url => {
    assert.equal(url, options.apiUrl + amrMediaRolloutPath);
    return { enabled: false, designEnabled: true };
  }), true);
});

test('missing identity prevents rollout lookup', async () => {
  let reads = 0;
  for (const key of ['externalWorkspaceId', 'amrWorkspaceMemberId', 'amrWorkspaceRole']) {
    for (const missing of [null, ' ']) {
      assert.equal(await resolveDesignVelaRollout({ ...user, [key]: missing }, options.apiUrl, async () => {
        reads++;
        return { designEnabled: true };
      }), false);
    }
  }
  assert.equal(reads, 0);
});

test('rollout lookup errors use legacy admission but cancellation propagates', async () => {
  assert.equal(await resolveDesignVelaRollout(user, options.apiUrl, async () => {
    throw new Error('rollout unavailable');
  }), false);
  const controller = new AbortController();
  await assert.rejects(resolveDesignVelaRollout({ ...user, signal: controller.signal }, options.apiUrl, async () => {
    controller.abort();
    throw new Error('interrupted');
  }), { name: 'AbortError' });
});

test('an uncertain SDK submission propagates without retry', async () => {
  let attempts = 0;
  const create = createVelaCloudClient(options, () => ({
    prepare: async input => ({ ...input, rule_version: '1' }),
    submitPrepared: async () => {
      attempts++;
      throw new Error('lost response');
    },
  }));
  await assert.rejects(create(user).submitPrepared!(
    { operation: 'images.generations', request: {}, rule_version: '1' },
    { headers: {}, idempotencyKey: 'one' },
  ), /lost response/);
  assert.equal(attempts, 1);
});
