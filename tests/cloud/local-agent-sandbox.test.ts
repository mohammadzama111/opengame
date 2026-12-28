import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Redis } from 'ioredis';
import { runtimeEnv } from '../../shared/runtime-env.ts';
import { InMemoryAuthCache } from '../../src/auth/key-value-cache.ts';
import { localSandbox, type SandboxSessions } from '../../src/services/local-agent-sandbox.ts';
import { localAgentUsage } from '../../src/services/local-agent-usage.ts';
import { makeConfig } from './mcp-pilot-turn.fixture.ts';

const turn = { workspaceId: randomUUID(), userId: randomUUID(), chatId: randomUUID(), turnId: 'local-' + randomUUID() };
const tools = ['read', 'write', 'edit', 'bash', 'prototype_verify', 'list_skills', 'read_skill']
  .map(name => ({ name, description: 'Test', inputSchema: { type: 'object' } }));

test('Pilot transport queries the original call after response loss, preserves images and rejects conflicting retries', async () => {
  const cache = new InMemoryAuthCache();
  const id = 'sandbox-' + randomUUID();
  const path = '/tool-turns/' + id;
  let sent = 0;
  let polls = 0;
  let finished = 0;
  let released = 0;
  let callId = '';
  const session = {
    async request(route: string, body?: object) {
      if (route === '/tool-turns') {
        assert.deepEqual(body, { requestId: turn.turnId });
        return { toolTurnId: id, tools, expiresAt: Date.now() + 90_000 };
      }
      if (route === path + '/calls') {
        const input = body as { callId: string };
        callId = input.callId;
        sent++;
        throw new Error('Lost response');
      }
      if (route === path + '/renew') return { sandboxDurationMs: 40 };
      if (route === path + '/finish') {
        finished++;
        assert.deepEqual(body, { outcome: 'cancelled' });
        return { sandboxDurationMs: 70, revisions: { mounted: 2 } };
      }
      assert.equal(route, path + '/calls/' + callId);
      assert.equal(body, undefined);
      polls++;
      return polls === 1 ? { callId, status: 'running' } : {
        callId, status: 'succeeded', content: [{ type: 'image', data: 'YQ==', mimeType: 'image/png' }],
      };
    },
    async mount(): Promise<never> { throw new Error('Unexpected mount'); },
    async commit() { return {}; },
    async renew() {},
    async release() { released++; },
  };
  const sessions: SandboxSessions = { open: async () => session, connect: async () => session };
  const api = localSandbox(cache, sessions, 0, 0);
  const peer = localSandbox(cache, sessions, 0, 0);
  await api.start(turn, 'device', []);
  assert.deepEqual(await peer.list(turn), tools);
  assert.equal(await peer.renew(turn), 40);
  for (const scope of ['userId', 'workspaceId', 'chatId', 'turnId']) {
    const foreign = { ...turn, [scope]: randomUUID() };
    assert.deepEqual(await peer.list(foreign), []);
    await assert.rejects(peer.call(foreign, 'id', 'bash', {}));
  }
  await assert.rejects(api.call(turn, 'id', 'unlisted', {}));
  const args = { command: 'echo once' };
  const running = await api.call(turn, 'id', 'bash', args);
  assert.equal(running.structuredContent?.status, 'running');
  assert.equal(running.structuredContent?.callId, callId);
  await assert.rejects(peer.call(turn, 'id', 'bash', { command: 'changed' }), { status: 409 });
  const reply = await peer.call(turn, 'id', 'bash', args);
  assert.equal(reply.content[0].type, 'image');
  assert.equal(sent, 1);
  assert.equal(polls, 2);
  for (const replica of [api, peer]) {
    assert.deepEqual(await replica.finish(turn, 'cancelled'), { revisions: { mounted: '2' }, sandboxDurationMs: 70 });
  }
  assert.equal(finished, 1);
  assert.equal(released, 1);
  await assert.rejects(api.call(turn, 'id', 'bash', args));
});

test('a tool turn rejects a manifest exposing tools outside the sandbox contract', async () => {
  let released = false;
  const session = {
    async request() { return { toolTurnId: 'id', expiresAt: Date.now(), tools: [{ ...tools[0], name: 'other' }] }; },
    async mount(): Promise<never> { throw new Error('Unexpected mount'); },
    async commit() { return {}; },
    async renew() {},
    async release() { released = true; },
  };
  const api = localSandbox(new InMemoryAuthCache(), { open: async () => session, connect: async () => session });
  await assert.rejects(api.start(turn, 'device', []));
  assert.ok(released);
});

test('Redis counts only new sandbox time across replicas, engines and UTC days',
  { skip: !runtimeEnv.source.OPENMOTION_TEST_REDIS_URL }, async () => {
    const redis = new Redis(runtimeEnv.source.OPENMOTION_TEST_REDIS_URL!);
    try {
      const config = { ...makeConfig(), APP_LOCAL_AGENT_DAILY_SANDBOX_SECONDS: 5 };
      const one = localAgentUsage(redis, config);
      const two = localAgentUsage(redis, config);
      const now = Date.parse('2026-01-01T23:59:59.000Z');
      const { userId, turnId } = turn;
      assert.deepEqual(await Promise.all([one, two].map(account => account(userId, 'codex', turnId, 3000, now))), [true, true]);
      assert.ok(await one(userId, 'codex', turnId, 2200, now));
      assert.ok(!await two(userId, 'claude', 'local-other', 2000, now));
      assert.ok(!await one(userId, 'antigravity', 'local-new', 0, now));
      assert.ok(await one(randomUUID(), 'codex', turnId, 0, now));
      assert.ok(await one(userId, 'codex', turnId, 5100, now + 3100));
      assert.ok(!await two(userId, 'codex', turnId, 8000, now + 7000));
    } finally {
      redis.disconnect();
    }
  });
