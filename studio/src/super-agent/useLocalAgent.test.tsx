// @vitest-environment happy-dom
import { act, useLayoutEffect } from 'react';
import { writeStorage } from '../gameHostBoundary/storage';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SuperAgentChat } from '../../../shared/super-agent';
import input from '../../../tests/cloud/fixtures/local-agent-start.json';
import { useLocalAgent } from './useLocalAgent';

const { enabled, fetchChat } = vi.hoisted(() => ({ enabled: vi.fn(), fetchChat: vi.fn() }));
vi.mock('../utils/cloudFeatures', () => ({ isCloudFeatureEnabled: enabled }));
vi.mock('./superAgentClient', () => ({ getSuperAgentChat: fetchChat }));

const apply = vi.fn();
const localTurn = { engine: 'codex', deviceHash: 'here', deviceName: 'Laptop', status: 'completed', turnId: 'local-one', seq: 0 };
const chat = { id: 'chat', messages: [], localTurn } as unknown as SuperAgentChat;
const agents = [{ engine: 'codex', status: 'ready', models: [{ id: input.model, label: input.model, reasoning: ['medium'] }] }];
const invoke = vi.fn();
let root: ReturnType<typeof createRoot>;
let result: ReturnType<typeof useLocalAgent>;
function Harness({ owner = 'one', value }: { owner?: string; value: SuperAgentChat | null }) {
  const agent = useLocalAgent(true, owner, value, apply);
  useLayoutEffect(() => { result = agent; }, [agent]);
  return null;
}
const render = (value: SuperAgentChat | null, owner?: string) => act(async () => {
  root.render(<Harness owner={owner} value={value} />);
});
function install(features = ['localAgent.v1']) {
  invoke.mockImplementation(async (name: string) => name === 'host.info'
    ? { ok: true, data: { features, agents, deviceHash: 'here' } }
    : name.endsWith('.start') ? { ok: true, data: { turnId: 'local-one' } } : { ok: false });
  window.odLocalAgentV1 = { invoke, subscribe: () => () => {} };
}
beforeEach(() => {
  root = createRoot(document.createElement('div'));
  enabled.mockReturnValue(true);
  fetchChat.mockResolvedValue({ conversation: chat });
});
afterEach(() => {
  act(() => root.unmount());
  delete window.odLocalAgentV1;
  vi.clearAllMocks();
  vi.restoreAllMocks();
  for (const owner of ['one', 'two']) writeStorage('local', 'om.localAgent.v1.' + owner, null);
});

it('requires the server flag and an advertised capability before offering a device', async () => {
  enabled.mockReturnValue(false);
  install();
  await render(null);
  expect(invoke).not.toHaveBeenCalled();
  expect(result.picker).toBeUndefined();
  enabled.mockReturnValue(true);
  const subscribed = vi.spyOn(window, 'addEventListener');
  install([]);
  await render(null);
  expect(result.picker).toBeUndefined();
  install();
  await act(async () => {
    const ready = subscribed.mock.calls.find(([type]) => type === 'message')?.[1];
    expect(ready).toBeTypeOf('function');
    (ready as EventListener)(new MessageEvent('message', { data: { type: 'od-local-agent-v1-ready' }, origin: location.origin, source: window }));
  });
  expect(result.picker?.agents).toHaveLength(1);
});

it('keeps history readable but prevents a cloud fallback or continuation on another device', async () => {
  await render(chat);
  expect(result.chat).toBe(chat);
  expect(result.blocked).toBe(true);
  act(() => result.selectCloud());
  expect(result.blocked).toBe(true);
  install();
  await render({ ...chat, localTurn: { ...chat.localTurn!, deviceHash: 'elsewhere' } }, 'two');
  expect(result.blocked).toBe(true);
  expect(result.picker?.bound?.deviceName).toBe('Laptop');
  await expect(result.start({ chatId: chat.id, prompt: 'hi', requestId: 'id' })).rejects.toThrow();
});

it('keeps a cloud conversation on cloud even with a device preference', async () => {
  install();
  await render(null);
  act(() => result.picker!.select('codex'));
  await render({ ...chat, localTurn: undefined, turnCount: 1 });
  expect(result.selected).toBe(false);
  expect(result.picker).toBeUndefined();
});

it('filters disabled engines before presenting host choices', async () => {
  install();
  enabled.mockImplementation(name => name !== 'localAgentCodex');
  await render(chat);
  expect(result.blocked).toBe(true);
  expect(result.picker?.bound?.status).toBe('disabled');
  enabled.mockReturnValue(true);
});

it('prevents another document from stopping or sending into an active desktop turn', async () => {
  install();
  await render({ ...chat, localTurn: { ...chat.localTurn!, status: 'running' } });
  expect(result.running).toBe(true);
  expect(result.picker?.readOnly).toBe(true);
  await expect(result.stop()).rejects.toThrow();
  await expect(result.start({ ...input, attachments: [], chatId: chat.id })).rejects.toThrow();
  expect(invoke.mock.calls.some(([name]) => name.endsWith('.stop') || name.endsWith('.start'))).toBe(false);
});

it('passes the exact selected model and effort to the device and stops on an account change', async () => {
  install();
  await render(null);
  act(() => result.picker!.select('codex'));
  act(() => result.picker!.setModel(input.model));
  act(() => result.picker!.setReasoning(input.reasoning));
  const { attemptId: _attempt, deviceId: _deviceId, deviceName: _deviceName, ...payload } = input;
  await act(async () => {
    await result.start({ chatId: chat.id, prompt: payload.prompt, requestId: payload.requestId,
      attachments: payload.attachments as SuperAgentChat['messages'][number]['attachments'] });
  });
  expect(invoke).toHaveBeenCalledWith('localAgent.v1.start', { ...payload, chatId: chat.id });
  await render(null, 'two');
  expect(invoke).toHaveBeenCalledWith('localAgent.v1.stop', { chatId: chat.id, turnId: 'local-one' });
  expect(result.selected).toBe(false);
});

it('refuses to replace an unavailable local model with a default', async () => {
  install();
  await render({ ...chat, localTurn: { ...chat.localTurn!, model: 'retired' } });
  await expect(result.start({ chatId: chat.id, prompt: 'hi', requestId: 'id' })).rejects.toThrow(/unavailable/);
  expect(invoke.mock.calls.some(([name]) => name.endsWith('.start'))).toBe(false);
});
