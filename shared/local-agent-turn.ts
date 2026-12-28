import type { AgentRunEvent } from './agent-runtimes.ts';
import type { SuperAgentChat, SuperAgentMessage, SuperAgentResourceAttachment } from './super-agent.ts';

export class LocalTurnSequenceGap extends Error {}
export const LOCAL_AGENT_ENGINES = ['codex', 'claude', 'antigravity'] as const;
export type LocalEngine = typeof LOCAL_AGENT_ENGINES[number];
export const engineFeatures = { codex: 'localAgentCodex', claude: 'localAgentClaude', antigravity: 'localAgentAntigravity' } as const;
export const localEngineName = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity' } as const;
export const LOCAL_TURN_PREFIX = 'local-';
export type LocalAgentStart = {
  chatId: string;
  requestId: string;
  prompt: string;
  model?: string;
  reasoning?: string;
  attachments?: SuperAgentResourceAttachment[];
};
export type LocalAgentEvent = { type: 'thread.started' } | Extract<AgentRunEvent, {
  type: 'message.delta' | 'message.complete' | 'tool.started' | 'tool.finished' | 'status.update' | 'turn.completed' | 'turn.failed'
}>;
export type LocalTurnEvent = { turnId: string; seq: number; event: LocalAgentEvent };
export type LocalTurn = {
  turnId: string;
  requestId: string;
  engine: LocalEngine;
  model?: string;
  reasoning?: string;
  previousTurnId?: string;
  attemptHash?: string;
  deviceHash?: string;
  deviceName?: string;
  paidGenerationPolicy?: import('./super-agent.ts').PaidGenerationPolicy;
  initialRevisions?: { studio: string; projectId: string; revision: string; title?: string; versionId?: string }[];
  wroteProject?: boolean;
  editedLocalFiles?: boolean;
  seq: number;
  leaseExpiresAt: number;
  status: 'running' | 'completed' | 'failed' | 'stopped' | 'interrupted';
  messageIndex?: number;
};

type MessageEvent = Extract<AgentRunEvent, { type: 'message.delta' | 'message.complete' }>;

export function localHistory(messages: SuperAgentMessage[]) {
  const history: { role: string; text: string }[] = [];
  let left = 24_000;
  for (let i = messages.length - 1; i >= 0 && left && history.length < 20; i--) {
    const m = messages[i];
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const text = m.text.slice(-Math.min(left, 6000));
    history.unshift({ role: m.role, text });
    left -= text.length;
  }
  return history;
}

/** Both gateway streams and client-owned turns replace the last delta with the final message. */
export function agentTextMessage(
  id: string, event: MessageEvent, previous?: SuperAgentMessage, now = Date.now(),
): SuperAgentMessage {
  const streaming = event.type === 'message.delta';
  const phase = event.phase ?? previous?.phase;
  return {
    id, role: 'assistant', createdAt: previous?.createdAt ?? now,
    text: streaming ? (previous?.text ?? '') + (event.delta ?? '') : event.text ?? '',
    status: streaming ? 'streaming' : 'completed',
    ...(phase ? { phase } : {}),
  };
}

/** Fold a contiguous batch into an owned copy of the conversation. Replays never append a delta twice. */
export function applyLocalTurnEvents(chat: SuperAgentChat, events: LocalTurnEvent[], now = Date.now()): SuperAgentChat {
  const current = chat.localTurn;
  if (!current || current.status !== 'running') return chat;
  const turn = { ...current };
  const messages = [...chat.messages];
  const activity = { ...chat.turnActivity, phase: chat.turnActivity?.phase ?? 'connecting',
    startedAt: chat.turnActivity?.startedAt ?? now, updatedAt: now };
  const result = { ...chat, localTurn: turn, messages, turnActivity: activity, updatedAt: now };
  function upsert(id: string, build: (previous?: SuperAgentMessage) => SuperAgentMessage) {
    const index = messages.findIndex(message => message.id === id);
    if (index < 0) messages.push(build());
    else messages[index] = build(messages[index]);
  }
  for (const { seq, turnId, event } of events) {
    if (turnId !== turn.turnId || seq !== turn.seq + 1) {
      if (turnId === turn.turnId && seq <= turn.seq) continue;
      throw new LocalTurnSequenceGap('Missing local turn events');
    }
    turn.seq = seq;
    switch (event.type) {
      case 'message.delta':
      case 'message.complete': {
        const id = `${turnId}:message:${event.messageId ?? '@' + (turn.messageIndex ?? 0)}`;
        upsert(id, previous => agentTextMessage(id, event, previous, now));
        activity.phase = event.type === 'message.delta' ? 'streaming' : 'thinking';
        if (!event.messageId && event.type === 'message.complete') turn.messageIndex = (turn.messageIndex ?? 0) + 1;
        break;
      }
      case 'tool.started':
      case 'tool.finished': {
        const id = `${turnId}:tool:${event.callId}`;
        const done = event.type === 'tool.finished';
        const label = event.title || event.tool;
        upsert(id, previous => ({
          id, role: 'tool', text: done ? event.summary ?? label : label,
          createdAt: previous?.createdAt ?? now, status: done ? 'completed' : 'streaming',
          toolEvent: {
            ...previous?.toolEvent, callId: event.callId, tool: event.tool, label,
            status: done ? event.ok ? 'completed' : event.policyBlocked ? 'blocked' : 'failed' : 'running',
            category: event.category ?? previous?.toolEvent?.category ?? 'mcp',
            startedAt: previous?.createdAt ?? now,
            ...(event.command ? { command: event.command } : {}),
            ...(event.fileOp ? { fileOp: event.fileOp } : {}),
            ...(event.files ? { files: event.files } : {}),
            ...(done ? { summary: event.summary, durationMs: event.durationMs, finishedAt: now, exitCode: event.exitCode } : {}),
          },
        }));
        activity.phase = done ? 'thinking' : 'tool';
        activity.activeToolName = done ? undefined : event.tool;
        break;
      }
      case 'status.update':
        activity.phase = event.phase;
        activity.label = event.label;
        activity.activeToolName = event.activeToolName;
        break;
      case 'turn.completed':
        result.modelDurationMs = event.modelDurationMs;
        break;
      case 'turn.failed':
        result.error = event.error;
        break;
    }
  }
  return result;
}

export function settleLocalTurn(
  chat: SuperAgentChat, status: Exclude<LocalTurn['status'], 'running'>, error?: string, now = Date.now(),
): void {
  if (!chat.localTurn) return;
  chat.localTurn.status = status;
  if (chat.localTurn.editedLocalFiles && !chat.localTurn.wroteProject) {
    chat.messages.push({ id: chat.localTurn.turnId + ':unsaved', role: 'assistant', createdAt: now,
      text: 'Changes are only on this device. They were not saved to the Studio project.', status: 'completed' });
  }
  chat.state = status === 'completed' ? 'idle' : status === 'stopped' ? 'cancelled' : 'failed';
  chat.error = status === 'interrupted' ? 'Local Agent disconnected. Send a message to continue.'
    : status === 'failed' ? error || chat.error || 'Local Agent failed.' : undefined;
  chat.errorCode = status === 'interrupted' ? 'INTERRUPTED' : undefined;
  chat.lastTurnDurationMs = Math.max(0, now - (chat.turnActivity?.startedAt ?? now));
  chat.lastTurnUsage = chat.turnActivity?.usage;
  chat.updatedAt = now;
  chat.turnActivity = undefined;
  for (const message of chat.messages) {
    if (message.status === 'streaming') message.status = 'completed';
    if (message.toolEvent?.status === 'running') message.toolEvent.status = 'failed';
  }
}
