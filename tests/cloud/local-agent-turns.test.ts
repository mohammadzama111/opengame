import test from 'node:test';
import input from './fixtures/local-agent-start.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { runtimeEnv } from '../../shared/runtime-env.ts';
import { createAuthMiddleware, createBrowserSession, createPgAuthStore, type AuthEnv } from '../../src/auth/index.ts';
import { verifyPilotTurnToken } from '../../src/auth/pilot-turn-token.ts';
import { CloudError } from '../../src/contracts/errors.ts';
import { createDbHandle } from '../../src/db/client.ts';
import { runMigrations } from '../../src/db/migrate.ts';
import { createMcpHttpRoutes, InMemoryMcpSessionStore, McpToolDispatcher } from '../../src/mcp/index.ts';
import { mountLocalAgentTurns } from '../../src/routes/local-agent-turns.ts';
import { createPgConversationStores } from '../../src/services/agent-conversations.ts';
import { createPgPilotTurnStores } from '../../src/services/agent-turns.ts';
import { createLocalAgentTurns } from '../../src/services/local-agent-turns.ts';
import { makeConfig, rpc } from './mcp-pilot-turn.fixture.ts';

test('client-owned turns default off', () => {
  assert.equal(makeConfig().APP_LOCAL_AGENT_ENABLED, false);
});

test('local turns across replicas bind browser sessions, accounts, leases and scoped MCP tokens',
  { skip: !runtimeEnv.source.OPENMOTION_TEST_DATABASE_URL }, async () => {
    const connectionString = runtimeEnv.source.OPENMOTION_TEST_DATABASE_URL!;
    await runMigrations({ connectionString });
    const { db, pool, close } = createDbHandle({ connectionString });
    const config = { ...makeConfig(), APP_LOCAL_AGENT_ENABLED: true, APP_LOCAL_AGENT_CLAUDE_ENABLED: true, PILOT_GRANT_ENCRYPTION_KEY: 'a'.repeat(32) };
    const store = createPgAuthStore(db);
    const workspaceId = randomUUID();
    const otherWorkspace = randomUUID();
    const a = { userId: randomUUID(), workspaceId };
    const b = { userId: randomUUID(), workspaceId };
    const chatId = randomUUID();
    const pending = input;
    const base = '/cloud-api/super-agent/chats/' + chatId + '/local-turns';
    function replica() {
      const turns = createLocalAgentTurns(db, store, config);
      const auth = { config, store, isPilotTurnActive: turns.isActive };
      const app = new Hono<AuthEnv>();
      app.onError((err, c) => {
        if (err instanceof CloudError) return c.json({ code: err.code }, err.status as 400);
        throw err;
      });
      mountLocalAgentTurns(app, createAuthMiddleware(auth), turns);
      app.route('/', createMcpHttpRoutes({
        auth, config, localProjects: turns.projects, dispatcher: new McpToolDispatcher(config, {}), sessionStore: new InMemoryMcpSessionStore(),
      }));
      return { app, turns };
    }
    const first = replica();
    const second = replica();
    const post = async (server: ReturnType<typeof replica>, session: { token: string }, path: string, body: object,
      expected = 200, overrides: Record<string, string> = {}) => {
      const res = await server.app.request(config.APP_PUBLIC_ORIGIN + base + path, {
        method: 'POST', body: JSON.stringify({ attemptId: pending.attemptId, ...body }),
        headers: { Origin: config.APP_PUBLIC_ORIGIN, Cookie: 'om_session=' + session.token, 'Content-Type': 'application/json', ...overrides },
      });
      assert.equal(res.status, expected, path || 'start');
      return await res.json() as { turnId: string; ackSeq: number; mcp?: { token: string }; status: string; instructions: string; context: { messages: {text:string}[]; previousTurnId?: string } };
    };
    const list = (token: string) => rpc(second.app, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { Authorization: 'Bearer ' + token });
    try {
      for (const { userId } of [a, b]) {
        await pool.query('INSERT INTO users(id,oidc_sub,display_name) VALUES($1,$2,$2)', [userId, userId]);
      }
      for (const workspace of [workspaceId, otherWorkspace]) {
        await pool.query('INSERT INTO workspaces(id,slug,name,owner_user_id) VALUES($1,$2,$2,$3)', [workspace, workspace, a.userId]);
        for (const actor of [a, b]) {
          await pool.query('INSERT INTO workspace_members(workspace_id,user_id,role) VALUES($1,$2,$3)', [workspace, actor.userId, 'editor']);
          await createPgConversationStores(db).forOwner({ ...actor, workspaceId: workspace }).chats.save({
            id: chatId, title: 'Test', messages: [], state: 'idle', approvals: [], artifacts: [],
          }, { version: null });
        }
      }
      const alice = await createBrowserSession(store, a);
      const cloudChatId = randomUUID();
      await createPgConversationStores(db).forOwner(a).chats.save({
        id: cloudChatId, title: 'Cloud', messages: [{ id: 'user', role: 'user', text: 'Cloud message' }],
        state: 'idle', approvals: [], artifacts: [],
      }, { version: null });
      const switchMode = await first.app.request(config.APP_PUBLIC_ORIGIN + base.replace(chatId, cloudChatId), {
        method: 'POST', body: JSON.stringify(pending),
        headers: { Origin: config.APP_PUBLIC_ORIGIN, Cookie: 'om_session=' + alice.token, 'Content-Type': 'application/json' },
      });
      assert.equal(switchMode.status, 409);
      const otherDevice = await createBrowserSession(store, a);
      const bob = await createBrowserSession(store, b);
      await post(first, alice, '', pending, 403, { Origin: 'https://untrusted.example' });
      await post(first, alice, '', { ...pending, engine: 'invalid' }, 400);
      await post(first, alice, '', { ...pending, prompt: undefined }, 400);
      await post(first, alice, '', { ...pending, attemptId: undefined }, 400);
      const turn = await post(first, alice, '', pending);
      const path = '/' + turn.turnId;
      assert.equal((await post(second, alice, '', pending)).turnId, turn.turnId);
      for (const change of [{ requestId: randomUUID() }, { attemptId: randomUUID() }, { model: 'other' },
        { reasoning: 'high' }, { attachments: [] }, { prompt: 'changed' }, { engine: 'claude' }]) {
        const clash = await post(second, alice, '', { ...pending, ...change }, 409);
        assert.equal(clash.mcp, undefined);
      }
      const wrong = { attemptId: randomUUID() };
      await post(second, alice, path + '/renew', wrong, 409);
      await post(second, alice, path + '/finish', { ...wrong, status: 'completed' }, 409);
      assert.equal(await createPgPilotTurnStores(db, config).forOwner(a).hold(chatId, 'gateway'), false);
      const renewed = await post(second, alice, path + '/renew', {});
      const claims = verifyPilotTurnToken(renewed.mcp!.token, config.SESSION_SECRET!);
      assert.deepEqual(claims, { ...a, chatId, turnId: turn.turnId });
      assert.equal(await second.turns.isActive({ ...claims!, ...b }), false);
      assert.equal(await second.turns.isActive({ ...claims!, workspaceId: otherWorkspace }), false);
      assert.equal(await second.turns.isActive({ ...claims!, chatId: randomUUID() }), false);
      const manifest = await list(turn.mcp!.token);
      assert.equal(manifest.status, 200);
      const names = ((await manifest.json()) as {result:{tools:{name:string}[]}}).result.tools.map(tool => tool.name);
      assert.ok(names.includes('opendesign_file_write') && names.includes('openmotion_assets_use'));
      assert.ok(names.includes('opendesign_publish'));
      assert.equal(names.filter(n => n.startsWith('opendesign_')).length, 11);
      assert.equal(first.turns.features(), ',localAgentV1,localAgentCodex,localAgentClaude');
      config.APP_LOCAL_AGENT_CODEX_ENABLED = false;
      assert.equal((await list(turn.mcp!.token)).status, 403);
      await post(first, alice, '', pending, 403);
      config.APP_LOCAL_AGENT_CODEX_ENABLED = true;
      await post(first, alice, '', { ...pending, engine: 'antigravity' }, 403);
      config.APP_LOCAL_AGENT_ENABLED = false;
      assert.equal((await list(turn.mcp!.token)).status, 403);
      config.APP_LOCAL_AGENT_ENABLED = true;
      const foreign = await post(second, bob, '', pending);
      assert.notEqual(foreign.turnId, turn.turnId);
      const batch = { events: [{ turnId: turn.turnId, seq: 1, event: { type: 'message.delta', delta: 'saved' } }] };
      await post(second, alice, path + '/events', { ...wrong, ...batch }, 409);
      for (const session of [bob, otherDevice]) {
        await post(second, session, path + '/events', batch, 404);
        await post(second, session, path + '/renew', {}, 404);
        await post(second, session, path + '/finish', { status: 'stopped' }, 404);
      }
      await post(first, alice, '/' + foreign.turnId + '/finish', { status: 'stopped' }, 404);
      await post(first, alice, path + '/renew', {}, 401, { Authorization: 'Bearer ' + foreign.mcp!.token });
      await post(second, alice, path + '/events', batch, 404, { 'X-OpenMotion-Workspace-Id': otherWorkspace });
      await post(first, alice, path + '/events', { events: [{ ...batch.events[0], seq: 2 }] }, 409);
      await post(first, alice, path + '/events', { events: [{ ...batch.events[0], turnId: foreign.turnId }] }, 409);
      for (const server of [second, first]) {
        assert.equal((await post(server, alice, path + '/events', batch)).ackSeq, 1);
      }
      const saved = (await createPgConversationStores(db).forOwner(a).chats.read(chatId))!.chat;
      assert.deepEqual(saved.messages.map(message => message.text), [pending.prompt, 'saved']);
      assert.deepEqual(saved.messages[0].attachments, pending.attachments);
      assert.equal((saved.localTurn as {model:string}).model, pending.model);
      assert.equal((saved.localTurn as {reasoning:string}).reasoning, pending.reasoning);
      assert.ok(!JSON.stringify(saved).includes(pending.attemptId));
      assert.ok(!JSON.stringify(saved).includes(pending.deviceId));
      assert.ok(!JSON.stringify(saved).includes(alice.sessionId));
      assert.ok(!JSON.stringify(saved).includes(turn.mcp!.token));
      await post(second, alice, path + '/finish', { status: 'stopped' });
      await post(first, alice, path + '/finish', { status: 'stopped' });
      await post(first, alice, path + '/finish', { status: 'stopped', ...wrong }, 409);
      await post(first, alice, '', { ...pending, ...wrong }, 409);
      await post(first, alice, '', { ...pending, deviceId: randomUUID(), requestId: randomUUID() }, 409);
      await post(first, alice, '', { ...pending, engine: 'claude', requestId: randomUUID() }, 409);
      assert.equal((await post(first, alice, '', pending)).mcp, undefined);
      assert.equal((await list(renewed.mcp!.token)).status, 401);
      assert.equal((await list(foreign.mcp!.token)).status, 200);
      await post(first, alice, path + '/events', batch, 409);
      await pool.query("UPDATE agent_turns SET heartbeat_at = now() - interval '1 minute' WHERE user_id=$1", [b.userId]);
      assert.equal((await list(foreign.mcp!.token)).status, 403);
      await post(first, bob, '/' + foreign.turnId + '/renew', {}, 409);
      const next = await post(first, bob, '', { ...pending, requestId: randomUUID() });
      assert.equal((await list(foreign.mcp!.token)).status, 401);
      assert.equal((await list(next.mcp!.token)).status, 200);
      await store.updateSessionWorkspace(bob.sessionId, otherWorkspace);
      assert.equal((await list(next.mcp!.token)).status, 403);
      const injected = 'UNTRUSTED_HISTORY_9715';
      const request = { ...pending, requestId: randomUUID(), prompt: injected, model: 'second' };
      const competing = await Promise.all([first, second].map(server => server.app.request(config.APP_PUBLIC_ORIGIN + base, {
        method: 'POST', headers: { Origin: config.APP_PUBLIC_ORIGIN, Cookie: 'om_session=' + alice.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, attemptId: randomUUID() }),
      })));
      assert.deepEqual(competing.map(r => r.status).sort(), [200, 409]);
      const winner = await competing.find(r => r.status === 200)!.json() as {turnId:string};
      assert.equal((await competing.find(r => r.status === 409)!.json() as {mcp?:unknown}).mcp, undefined);
      await pool.query("UPDATE agent_turns SET heartbeat_at = now() - interval '1 minute' WHERE user_id=$1", [a.userId]);
      await post(first, alice, '', { ...request, attemptId: randomUUID() }, 409);
      const resumed = await post(second, alice, '', { ...pending, requestId: randomUUID() });
      assert.ok(resumed.context.messages.some(m => m.text === injected));
      assert.ok(!resumed.instructions.includes(injected));
      assert.equal(resumed.context.previousTurnId, undefined);
      assert.notEqual(resumed.turnId, winner.turnId);
      await post(first, alice, '/' + resumed.turnId + '/finish', { status: 'completed' });
      const continued = await post(first, alice, '', { ...pending, requestId: randomUUID() });
      assert.equal(continued.context.previousTurnId, resumed.turnId);
      await post(second, alice, '/' + continued.turnId + '/finish', { status: 'completed' });
      const logout = await post(second, alice, '', { ...pending, requestId: randomUUID() });
      await store.revokeSessionById(alice.sessionId);
      assert.equal((await list(logout.mcp!.token)).status, 403);
    } finally {
      await pool.query('DELETE FROM workspaces WHERE id IN ($1, $2)', [workspaceId, otherWorkspace]);
      await pool.query('DELETE FROM users WHERE id IN ($1, $2)', [a.userId, b.userId]);
      await close();
    }
  });
