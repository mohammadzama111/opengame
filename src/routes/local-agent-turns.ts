import type { Hono, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { LOCAL_AGENT_ENGINES } from '../../shared/local-agent-turn.ts';
import type { AuthEnv } from '../auth/middleware.ts';
import { hasMinRole, hasScope, isWorkspaceWritable } from '../contracts/auth.ts';
import { CloudError } from '../contracts/errors.ts';
import type { createLocalAgentTurns, LocalOperation } from '../services/local-agent-turns.ts';

const id = z.string().min(1).max(200);
const attemptId = z.string().uuid();
const text = z.string().max(128_000);
const duration = z.number().nonnegative().optional();
const messageId = id.optional();
const phase = z.enum(['commentary', 'partial_answer', 'final_answer']).optional();
const fileOp = z.object({
  action: z.enum(['read', 'create', 'edit', 'delete', 'move']), path: z.string().min(1).max(4096),
  oldPath: z.string().max(4096).optional(), addedLines: duration, removedLines: duration,
});
const tool = {
  fileOp: fileOp.optional(), files: z.array(fileOp).max(100).optional(),
  callId: id, tool: id, title: z.string().max(512).optional(), command: z.string().max(8192).optional(),
  category: z.enum(['file_read', 'file_write', 'file_edit', 'file_delete', 'command', 'search', 'web', 'mcp', 'agent', 'tool']).optional(),
};
// Persist display fields only. Raw tool arguments and results can carry credentials, local paths or large blobs.
const event = z.discriminatedUnion('type', [
  z.object({ type: z.literal('thread.started') }),
  z.object({ type: z.literal('message.delta'), delta: text, messageId, phase }),
  z.object({ type: z.literal('message.complete'), text, messageId, phase }),
  z.object({ type: z.literal('tool.started'), ...tool }),
  z.object({ type: z.literal('tool.finished'), ...tool, ok: z.boolean(), durationMs: duration,
    policyBlocked: z.boolean().optional(), summary: text.optional(), exitCode: z.number().optional() }),
  z.object({ type: z.literal('status.update'), phase: z.enum(['connecting', 'thinking', 'tool', 'streaming']),
    label: z.string().max(512).optional(), activeToolName: id.optional() }),
  z.object({ type: z.literal('turn.completed'), modelDurationMs: duration }),
  z.object({ type: z.literal('turn.failed'), error: text }),
]);

const start = z.object({
  deviceId: z.string().uuid(), deviceName: z.string().trim().min(1).max(96),
  attemptId, engine: z.enum(LOCAL_AGENT_ENGINES),
  requestId: id, prompt: text.refine(v => v.trim().length > 0),
  model: id.optional(), reasoning: id.optional(),
  attachments: z.array(z.object({
    kind: z.enum(['motion-project', 'game-project', 'design-project', 'asset', 'file', 'skill', 'motion-template']),
    id, title: z.string().max(512), versionId: id.optional(), assetId: id.optional(),
  })).max(32).optional(),
}).strict();
const events = z.object({ attemptId, events: z.array(z.object({
  turnId: id, seq: z.number().int().positive().safe(), event,
})).min(1).max(256) }).strict();
const finish = z.object({
  localFilesChanged: z.boolean().optional(),
  attemptId, status: z.enum(['completed', 'failed', 'stopped', 'interrupted']), error: text.optional(),
}).strict();

export function mountLocalAgentTurns(
  app: Hono<AuthEnv>, auth: MiddlewareHandler<AuthEnv>, service: ReturnType<typeof createLocalAgentTurns>,
) {
  const base = '/cloud-api/super-agent/chats/:chatId/local-turns';
  const limit = bodyLimit({ maxSize: 1024 * 1024 });
  const handle = (action: LocalOperation['kind']): MiddlewareHandler<AuthEnv> => async c => {
    c.header('Cache-Control', 'private, no-store');
    const actor = c.get('auth');
    const sessionId = actor?.authMethod === 'session_cookie' ? actor.sessionId
      : actor?.authMethod === 'dev_bypass' && actor.authMode === 'dev' ? 'dev' : undefined;
    if (!actor || !sessionId || !hasMinRole(actor, 'editor') || !isWorkspaceWritable(actor)
      || !hasScope(actor, 'projects:write') || !hasScope(actor, 'mcp:tools')) {
      throw new CloudError('FORBIDDEN', 'A writable Studio session is required.', { status: 403 });
    }
    const chatId = c.req.param('chatId');
    const turnId = c.req.param('turnId');
    const body: unknown = await c.req.json().catch(cause => {
      throw new CloudError('INVALID_ARGUMENT', 'A JSON body is required.', { status: 400, cause });
    });
    const attempt = z.object({ attemptId }).safeParse(body);
    if (attempt.success && chatId && chatId.length <= 200) {
      const owner = { auth: actor, workspaceId: actor.workspaceId, userId: actor.userId, sessionId, attemptId: attempt.data.attemptId };
      if (action === 'start') {
        const parsed = start.safeParse(body);
        if (parsed.success) return c.json(await service.run(owner, chatId, { kind: action, input: parsed.data }));
      } else if (turnId && turnId.length <= 200) {
        if (action === 'renew' && z.object({ attemptId }).strict().safeParse(body).success) {
          return c.json(await service.run(owner, chatId, { kind: action, turnId }));
        }
        if (action === 'events') {
          const parsed = events.safeParse(body);
          if (parsed.success) return c.json(await service.run(owner, chatId, {
            kind: action, turnId, events: parsed.data.events.map(({ turnId, seq, event }) => ({ turnId, seq, event })),
          }));
        }
        if (action === 'finish') {
          const parsed = finish.safeParse(body);
          if (parsed.success) return c.json(await service.run(owner, chatId, { kind: action, turnId, ...parsed.data }));
        }
      }
    }
    throw new CloudError('INVALID_ARGUMENT', 'Invalid local turn request.', { status: 400 });
  };
  app.post(base, auth, limit, handle('start'));
  for (const action of ['events', 'renew', 'finish'] as const) {
    app.post(`${base}/:turnId/${action}`, auth, limit, handle(action));
  }
}
