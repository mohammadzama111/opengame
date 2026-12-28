import type { toolTurnClient } from '../../gateway/cloud/local-tool-turn-client.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import type { PilotProjectMount } from '@powerformer-internal/pilot-sdk';
import { sha256Hex, type AuthKeyValueCache } from '../auth/store.ts';
import type { PilotTurnClaims } from '../auth/pilot-turn-token.ts';
import { CloudError } from '../contracts/errors.ts';
import type { McpToolCallResponse } from '../mcp/tool-dispatcher.ts';

const sandboxName = z.enum(['read', 'write', 'edit', 'bash', 'prototype_verify', 'list_skills', 'read_skill']);
const tool = z.object({
  name: sandboxName, description: z.string(), inputSchema: z.object({ type: z.literal('object') }).passthrough(),
});
const identifier = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,199}$/);
const started = z.object({
  toolTurnId: identifier, expiresAt: z.union([z.string(), z.number()]), tools: z.array(tool).max(32),
});
const block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('image'), mimeType: z.string(), data: z.string() }),
]);
const result = z.object({
  callId: identifier, status: z.enum(['running', 'succeeded', 'failed', 'unknown']),
  content: z.array(block).optional(), isError: z.boolean().optional(), error: z.unknown().optional(),
});
const revisions = z.record(z.string(), z.union([z.string(), z.number()]).transform(String));
const usage = z.object({ sandboxDurationMs: z.number().int().nonnegative() });
const finished = usage.extend({ revisions });
export type SandboxProject = { projectId: string; shelfProjectId: string; access: 'rw' };
export type SandboxOutcome = 'completed' | 'cancelled' | 'failed';
export interface LocalSandbox {
  start(turn: PilotTurnClaims, sessionId: string, projects: SandboxProject[]): Promise<void>;
  list(turn: PilotTurnClaims): Promise<z.infer<typeof tool>[]>;
  mount(turn: PilotTurnClaims, project: SandboxProject): Promise<PilotProjectMount>;
  commit(turn: PilotTurnClaims): Promise<Record<string, string>>;
  call(turn: PilotTurnClaims, id: string, name: string, args: Record<string, unknown>): Promise<McpToolCallResponse>;
  renew(turn: PilotTurnClaims): Promise<number | undefined>;
  finish(turn: PilotTurnClaims, outcome: SandboxOutcome): Promise<z.infer<typeof finished>>;
}

export function sandboxUnavailable(): never {
  throw new CloudError('SERVICE_UNAVAILABLE', 'Cloud sandbox unavailable. Retry with the same request ID.', { status: 503 });
}

type PilotConnection = {
  request: ReturnType<typeof toolTurnClient>;
  mount(project: SandboxProject): Promise<PilotProjectMount>;
  commit(): Promise<Record<string, string>>;
  renew(): Promise<void>;
  release(): Promise<void>;
};
export interface SandboxSessions {
  open(turn: PilotTurnClaims, sessionId: string, projects: SandboxProject[]): Promise<PilotConnection>;
  connect(turn: PilotTurnClaims): Promise<PilotConnection>;
}

/** Only session-relative Pilot paths are accepted here. Clients never choose the session or tool turn. */
export function localSandbox(cache: AuthKeyValueCache, sessions: SandboxSessions, pollMs = 750, budgetMs = 20_000): LocalSandbox {
  const key = (t: PilotTurnClaims) => 'local-tools:' + sha256Hex(JSON.stringify([t.workspaceId, t.userId, t.chatId, t.turnId]));
  const ttl = 4 * 60 * 60 + 120;
  const read = async (turn: PilotTurnClaims) => {
    const saved = await cache.get(key(turn));
    if (!saved) return sandboxUnavailable();
    const data = started.parse(JSON.parse(saved));
    return { ...data, path: `/tool-turns/${encodeURIComponent(data.toolTurnId)}` as const };
  };
  return {
    async start(turn, sessionId, projects) {
      if (await cache.get(key(turn))) return;
      const session = await sessions.open(turn, sessionId, projects);
      try {
        const data = started.parse(await session.request('/tool-turns', { requestId: turn.turnId }));
        if (new Set(data.tools.map(t => t.name)).size !== data.tools.length) sandboxUnavailable();
        await cache.set(key(turn), JSON.stringify(data), ttl);
      } catch (error) {
        await session.release();
        throw error;
      }
    },
    // During reservation Pilot discovers the workspace tools before it has returned its own definitions.
    async list(turn) { return await cache.get(key(turn)) ? (await read(turn)).tools : []; },
    async mount(turn, project) {
      await read(turn);
      return (await sessions.connect(turn)).mount(project);
    },
    async commit(turn) {
      await read(turn);
      return (await sessions.connect(turn)).commit();
    },
    async renew(turn) {
      const { path } = await read(turn);
      const session = await sessions.connect(turn);
      await session.renew();
      return usage.parse(await session.request(`${path}/renew`, {})).sandboxDurationMs;
    },
    async finish(turn, outcome) {
      const receipt = await cache.get(key(turn) + ':finished');
      if (receipt) return finished.parse(JSON.parse(receipt));
      if (!await cache.get(key(turn))) return { revisions: {}, sandboxDurationMs: 0 };
      const { path } = await read(turn);
      const session = await sessions.connect(turn);
      const data = finished.parse(await session.request(`${path}/finish`, { outcome }));
      await cache.set(key(turn) + ':finished', JSON.stringify(data), 300);
      await cache.del(key(turn));
      await session.release();
      return data;
    },
    async call(turn, id, name, args) {
      const { path, tools } = await read(turn);
      if (!tools.some(t => t.name === name) || !id || id.length > 256) {
        throw new CloudError('INVALID_ARGUMENT', 'Use a listed tool and a stable call ID.');
      }
      const callId = sha256Hex(JSON.stringify([turn.turnId, id]));
      const digest = sha256Hex(JSON.stringify([name, args], (_, value) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value));
      const memo = key(turn) + ':' + callId;
      const prior = await cache.get(memo);
      if (prior && prior !== digest) throw new CloudError('REQUEST_ID_CONFLICT', 'Call ID used with different input.', { status: 409 });
      const session = await sessions.connect(turn);
      const deadline = Date.now() + budgetMs;
      const query = () => session.request(`${path}/calls/${callId}`);
      // The same ID is also fenced by Pilot if two replicas race, or a POST response is lost.
      if (!prior) await cache.set(memo, digest, ttl);
      const submit = () => session.request(`${path}/calls`, { callId, name, arguments: args });
      const lookup = () => query().catch(error => {
        if (error instanceof CloudError && error.status === 404) return submit();
        throw error;
      });
      let reply = result.parse(await (prior ? lookup() : submit().catch(error => {
        if (error instanceof CloudError && error.status !== 503) throw error;
        return lookup();
      })));
      for (;;) {
        if (reply.callId !== callId) return sandboxUnavailable();
        if (reply.status === 'unknown') {
          return { isError: true, content: [{ type: 'text', text: 'Execution status unknown. Inspect the project before deciding what to do. Do not automatically repeat the command.' }] };
        }
        if (reply.status !== 'running') {
          const isError = reply.status === 'failed' || reply.isError === true;
          return { isError, content: reply.content ?? [{ type: 'text', text: isError ? 'Sandbox tool failed.' : 'Done' }] };
        }
        if (Date.now() >= deadline) {
          const data = { status: 'running', callId };
          return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
        }
        await wait(pollMs);
        reply = result.parse(await query());
      }
    },
  };
}
