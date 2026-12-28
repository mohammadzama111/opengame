import { studioContentHash } from '../utils/studioFileVersion';
import { useEffect, useRef, useState } from 'react';
import {
  LOCAL_AGENT_ENGINES, LOCAL_TURN_PREFIX, LocalTurnSequenceGap, applyLocalTurnEvents, engineFeatures, settleLocalTurn,
  type LocalEngine, type LocalAgentStart, type LocalTurnEvent,
} from '../../../shared/local-agent-turn';
import type { SuperAgentChat } from '../../../shared/super-agent';
import { isCloudFeatureEnabled } from '../utils/cloudFeatures';
import { readStorage, writeStorage } from '../gameHostBoundary/storage';
import { getSuperAgentChat } from './superAgentClient';

const capability = 'localAgent.v1';
type AgentStatus = {
  engine: LocalEngine; status: 'ready' | 'not_installed' | 'signed_out' | 'offline' | 'unsupported' | 'quota_exceeded';
  models?: { id: string; label: string; reasoning?: string[] }[];
};
export type LocalAgentChoice = {
  agents: AgentStatus[];
  selected?: LocalEngine;
  select: (engine?: LocalEngine) => void;
  model?: string;
  setModel: (model: string) => void;
  reasoning?: string;
  setReasoning: (reasoning: string) => void;
  blocked: boolean;
  bound?: { engine: LocalEngine; deviceName: string; status?: AgentStatus['status'] | 'disabled' };
  newChat?: (engine?: LocalEngine) => void;
  showNotice?: boolean;
  readOnly: boolean;
};
type Preference = { selected?: LocalEngine; model?: string; reasoning?: string };
function deviceChoice(key: string): Preference | undefined {
  try {
    const saved = JSON.parse(readStorage('local', key) ?? 'null');
    if (saved && LOCAL_AGENT_ENGINES.includes(saved.selected)) return saved;
  } catch {
    console.warn('Ignoring an unreadable local agent preference.');
    return undefined;
  }
}
type Address = { chatId: string; turnId: string };
type Replay = { ackSeq: number; events: LocalTurnEvent[] };
type DocumentAgent = {
  invoke(name: string, params: Record<string, unknown>): Promise<{ ok: boolean; data?: unknown }>;
  subscribe(listener: (event: LocalTurnEvent) => void): () => void;
};

declare global {
  interface Window { odLocalAgentV1?: DocumentAgent }
}

async function invoke<T>(host: DocumentAgent, method: string, input: Record<string, unknown>) {
  if (host !== window.odLocalAgentV1) throw new Error('Local Agent unavailable');
  const result = await host.invoke(method === 'host.info' ? method : capability + '.' + method, input);
  if (!result?.ok) throw new Error('Local Agent unavailable');
  return result.data as T;
}

function useDocumentAgent(enabled: boolean) {
  const [bridge, setBridge] = useState<{ host: DocumentAgent; agents: AgentStatus[]; deviceHash: string }>();
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    async function discover() {
      const candidate = window.odLocalAgentV1;
      if (!candidate) return;
      try {
        const info = await invoke<{ features: string[]; agents?: AgentStatus[]; deviceId?: string; deviceHash?: string }>(candidate, 'host.info', {});
        const deviceHash = info?.deviceHash ?? (info?.deviceId && await studioContentHash(info.deviceId));
        if (disposed || candidate !== window.odLocalAgentV1) return;
        const agents = info?.agents?.filter(a => LOCAL_AGENT_ENGINES.includes(a.engine) && isCloudFeatureEnabled(engineFeatures[a.engine], true)
          && ['ready', 'not_installed', 'signed_out', 'offline', 'unsupported', 'quota_exceeded'].includes(a.status));
        setBridge(info?.features?.includes(capability) && agents?.length && deviceHash ? { host: candidate, agents, deviceHash } : undefined);
      } catch {
        if (!disposed) setBridge(undefined);
      }
    }
    function ready(event: MessageEvent) {
      if (event.source === window && event.origin === location.origin && event.data?.type === 'od-local-agent-v1-ready') void discover();
    }
    window.addEventListener('message', ready);
    window.addEventListener('focus', discover);
    void discover();
    return () => { disposed = true; window.removeEventListener('focus', discover); window.removeEventListener('message', ready); };
  }, [enabled]);
  return enabled ? bridge : undefined;
}

/** Page state is an overlay. Only acknowledged cloud snapshots go into the shared conversation cache. */
export function useLocalAgent(
  cloud: boolean, owner: string, chat: SuperAgentChat | null, apply: (chat: SuperAgentChat) => void,
) {
  const bridge = useDocumentAgent(cloud && isCloudFeatureEnabled('localAgentV1', true));
  const host = bridge?.host;
  const [choice, setChoice] = useState<Preference & { owner: string; chatId?: string }>();
  const [discovered, setDiscovered] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDiscovered(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  const [overlay, setOverlay] = useState<{ owner: string; chat: SuperAgentChat }>();
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const snapshot = useRef(chat);
  snapshot.current = chat;
  const chatId = chat?.id;
  const running = chat?.localTurn?.status === 'running';
  const turnId = running ? chat?.localTurn?.turnId : undefined;
  const owned = useRef<Address | undefined>(undefined);
  const [attached, setAttached] = useState<string>();
  const lastOwner = useRef(owner);
  useEffect(() => {
    if (owner === lastOwner.current) return;
    lastOwner.current = owner;
    if (owned.current && host) void invoke(host, 'stop', owned.current).catch(error => console.warn('Local stop failed', error.name));
    owned.current = undefined;
    setChoice(undefined);
    setOverlay(undefined);
    setAttached(undefined);
  }, [owner, host]);

  useEffect(() => {
    if (!chatId || !turnId) return;
    const address = { chatId, turnId };
    let disposed = false;
    let loading = false;
    let replaying = false;
    let live = snapshot.current!;
    const valid = () => !disposed && currentOwner.current === owner;
    async function refresh() {
      if (loading || !valid()) return;
      loading = true;
      try {
        const { conversation } = await getSuperAgentChat(address.chatId, { fresh: true });
        if (!valid()) return;
        apply(conversation);
        if (conversation.localTurn?.turnId !== turnId || conversation.localTurn?.status !== 'running') {
          if (owned.current?.turnId === turnId) owned.current = undefined;
        } else if (conversation.localTurn.seq >= live.localTurn!.seq) live = conversation;
      } catch {
        if (valid()) {
          setAttached(undefined);
          if (Date.now() >= live.localTurn!.leaseExpiresAt) {
            const interrupted = structuredClone(live);
            settleLocalTurn(interrupted, 'interrupted');
            apply(interrupted);
          }
        }
      } finally {
        loading = false;
      }
    }
    function merge(events: LocalTurnEvent[]) {
      if (!valid()) return;
      try {
        live = applyLocalTurnEvents(live, events);
        setOverlay({ owner, chat: live });
        for (const { event } of events) {
          if (event.type === 'turn.completed' || event.type === 'turn.failed') void refresh();
        }
      } catch (error) {
        if (!(error instanceof LocalTurnSequenceGap)) throw error;
        void refresh();
      }
    }
    async function replay() {
      if (!host || replaying || !valid() || bridge?.deviceHash !== live.localTurn?.deviceHash) return;
      replaying = true;
      try {
        for (;;) {
          const afterSeq = live.localTurn!.seq;
          const data = await invoke<Replay>(host, 'replay', { ...address, afterSeq });
          if (!valid() || !Array.isArray(data?.events)) return;
          owned.current = address;
          setAttached(address.turnId);
          merge(data.events);
          if (data.events.length < 8 || live.localTurn!.seq <= afterSeq) break;
        }
      } catch {
        // Other devices can read the saved prefix but have no right to approve or stop this turn.
        if (valid()) setAttached(undefined);
      } finally {
        replaying = false;
      }
    }
    const unsubscribe = host?.subscribe(payload => {
      if (payload.turnId === turnId) merge([payload]);
    });
    void replay();
    const timer = window.setInterval(() => { void refresh(); void replay(); }, 3000);
    return () => { disposed = true; window.clearInterval(timer); unsubscribe?.(); };
  }, [chatId, turnId, host, bridge?.deviceHash, owner, apply]);

  const key = 'om.localAgent.v1.' + owner.split('|')[0];
  const current = choice?.owner === owner && choice.chatId === chatId ? choice : undefined;
  const local = chat?.localTurn;
  const fixedCloud = !local && Boolean(chat?.turnCount || chat?.threadId || chat?.messages.some(m => m.role === 'user'));
  const onDevice = Boolean(local?.deviceHash && bridge?.deviceHash === local.deviceHash);
  const preference = fixedCloud ? undefined : current ?? (local
    ? { selected: local.engine, model: local.model, reasoning: local.reasoning } : bridge ? deviceChoice(key) : undefined);
  const agent = bridge?.agents.find(a => a.engine === preference?.selected);
  const selected = (!local || onDevice) && agent?.status === 'ready' ? agent.engine : undefined;
  const model = preference?.model;
  const reasoning = preference?.reasoning;
  const readOnly = Boolean(turnId && (!onDevice || attached !== turnId));
  const blocked = Boolean((local || preference?.selected) && !selected);
  function choose(next: Preference, target = chatId) {
    setChoice({ ...next, owner, chatId: target });
    if (!bridge) return;
    try {
      writeStorage('local', key, next.selected ? JSON.stringify(next) : null);
    } catch {
      console.warn('Using the local agent preference for this window only.');
      return;
    }
  }
  const picker: LocalAgentChoice | undefined = !fixedCloud && (bridge || local) ? {
    agents: bridge?.agents ?? [], selected, model, reasoning, readOnly, blocked,
    bound: local ? { engine: local.engine, deviceName: local.deviceName ?? '',
      status: !isCloudFeatureEnabled(engineFeatures[local.engine], true) ? 'disabled' : onDevice ? agent?.status : undefined } : undefined,
    showNotice: discovered && (blocked || readOnly || Boolean(local && chat?.state === 'failed')),
    select: engine => { if (!local) choose({ selected: engine }); },
    setModel: model => choose({ selected, model: model || undefined }),
    setReasoning: reasoning => choose({ selected, model, reasoning: reasoning || undefined }),
  } : undefined;
  function selectCloud() {
    if (bridge && !local && !fixedCloud) choose({});
  }
  function selectNew(target: string, engine?: LocalEngine) {
    choose({ selected: engine }, target);
  }

  async function start(input: LocalAgentStart) {
    if (!host || !selected || owner !== currentOwner.current || running) throw new Error('Local Agent unavailable');
    if (model && !agent?.models?.some(m => m.id === model && (!reasoning || m.reasoning?.includes(reasoning)))) {
      throw new Error('The selected model or reasoning level is unavailable on this device. Choose another model.');
    }
    const attachments = input.attachments?.map(({ kind, id, title, versionId, assetId }) => ({ kind, id, title, versionId, assetId }));
    const result = await invoke<{ turnId: string }>(host, 'start', { ...input, engine: selected, model, reasoning, attachments });
    if (!result?.turnId?.startsWith(LOCAL_TURN_PREFIX)) throw new Error('Invalid local turn');
    const address = { chatId: input.chatId, turnId: result.turnId };
    if (owner !== currentOwner.current) {
      await invoke(host, 'stop', address);
      return;
    }
    owned.current = address;
    setAttached(address.turnId);
    setChoice({ owner, chatId: input.chatId, selected, model, reasoning });
    let { conversation } = await getSuperAgentChat(input.chatId, { fresh: true });
    // A simultaneous first navigation can join an in-flight GET from before the reservation.
    if (owner === currentOwner.current && conversation.localTurn?.turnId !== result.turnId) {
      ({ conversation } = await getSuperAgentChat(input.chatId, { fresh: true }));
    }
    if (owner === currentOwner.current) apply(conversation);
  }

  async function stop() {
    if (!host || !chatId || !turnId || readOnly) throw new Error('Local Agent unavailable');
    await invoke(host, 'stop', { chatId, turnId });
    const { conversation } = await getSuperAgentChat(chatId, { fresh: true });
    if (owner === currentOwner.current) apply(conversation);
  }

  const view = overlay?.owner === owner && turnId && overlay.chat.localTurn?.turnId === turnId
    && overlay.chat.localTurn.seq >= chat!.localTurn!.seq ? overlay.chat : chat;
  return { picker, selected: Boolean(selected), running, blocked, start, stop, selectCloud, selectNew, chat: view };
}
