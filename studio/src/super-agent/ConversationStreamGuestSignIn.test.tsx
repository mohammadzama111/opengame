// @vitest-environment happy-dom
// OPEND-6277: a cloud guest has no runnable Agent, so the send button signs them in instead of sitting
// disabled with no explanation, and the prompt comes back after the sign-in page round trip.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PENDING_DRAFT_TTL_MS } from '../../../shared/draft-carry';
import { DEFAULT_MODE_COMPOSER_OPTIONS } from './ModeComposerControls';
import { guestAttachments } from './guestSendDraft';
import { armGuestLoginRedirect, guestLogoutRevision, saveGuestSendDraft, takeGuestSendDraft } from '../utils/guestSendDraftSession';
import { setPrivateSwrIdentity } from '../motion/swrCache';
import { dispatchCloudSignOutAccountChanged } from '../utils/cloudRuntime';
import { NearScreenIntersectionObserver } from '../hooks/intersectionObserverTestUtils';
import { readStorage, writeStorage } from '../gameHostBoundary/storage';
import * as availability from '../gameHostBoundary/availability';
import { I18nProvider } from '../i18n/I18n';
import type { AgentRuntimeInfo } from '../../../shared/agent-runtimes';
import { PILOT_AGENT_ID, PILOT_RUNTIME_ID } from '../../../shared/agent-runtimes';
import type { SuperAgentResourceAttachment } from '../../../shared/super-agent';
import { createPublicBase, renderPublicBaseMeta, resetPublicBaseCache } from '../../../shared/public-base';
import type { GameCard } from '../../../shared/game-contract';
import { ConversationStream, type AgentSelection } from './ConversationStream';
import { subscribeEntitlementModal, type EntitlementModalRequest } from '../motion/entitlementModalBus';

const cloudState = vi.hoisted(() => ({ guest: true }));
vi.mock('../utils/cloudRuntime', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/cloudRuntime')>()),
  useIsKnownCloudGuest: () => cloudState.guest,
}));

const startAccountLogin = vi.hoisted(() => vi.fn(async ({ entryId }: { entryId?: string }) => leaveForLogin(entryId)));
vi.mock('../motion/accountLogin', () => ({ startAccountLogin }));

vi.mock('../motion/tracking', () => ({ trackMotion: vi.fn(async () => 'queued') }));
const trackV2ElementClicked = vi.hoisted(() => vi.fn(() => 'queued'));
vi.mock('../motion/trackingV2', async importOriginal => ({
  ...(await importOriginal<typeof import('../motion/trackingV2')>()),
  trackV2ElementClicked,
}));

const DRAFT_KEY = 'om:sa-guest-send-draft';

function leaveForLogin(entryId = 'sidebar') {
  armGuestLoginRedirect(entryId);
  document.body.dispatchEvent(new PageTransitionEvent('pagehide', { bubbles: true }));
}
let container: HTMLDivElement | null = null;
let root: Root | null = null;
let seedId = 1;

const flush = async () => {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('IntersectionObserver', NearScreenIntersectionObserver);
  cloudState.guest = true;
  startAccountLogin.mockClear();
  trackV2ElementClicked.mockClear();
  sessionStorage.clear();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  if (root) act(() => { root!.unmount(); });
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

const template = (id: string, title: string): GameCard => ({
  id, title, description: title, genre: 'platformer', style: 'pixel', setting: null, multiplayer: false, maxPlayers: 1,
  orientation: 'landscape', status: 'published', cover: null, playUrl: `/api/games/${id}/play/index.html`, plays: 1,
  likes: 0, dislikes: 0, reaction: 0, favorite: false, source: 'template', remixOf: null, controls: 'Arrow keys',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
});

function render(
  promptText?: string,
  gameTemplate?: GameCard,
  overrides?: { runtimes?: AgentRuntimeInfo[]; selection?: AgentSelection; key?: number; mode?: 'game' | 'image' | 'motion' | 'design' | null; attachments?: SuperAgentResourceAttachment[] },
) {
  const id = seedId++;
  const onAttachmentsChange = vi.fn<(items: SuperAgentResourceAttachment[]) => void>();
  const onSend = vi.fn(async () => true);
  act(() => {
    root!.render(
      <I18nProvider initialLocale="en">
        <ConversationStream
          key={overrides?.key ?? id}
          active
          chat={null}
          requestedMode={overrides?.mode === undefined ? 'game' : overrides.mode}
          requestedDesignModule={null}
          loading={false}
          loadFailed={false}
          sending={false}
          sidebarOpen={false}
          viewerOpen={false}
          counts={null}
          attachments={overrides?.attachments ?? []}
          {...(promptText !== undefined ? { draftSeed: { id, text: promptText } } : {})}
          {...(gameTemplate ? { gameTemplateSeed: { id, game: gameTemplate } } : {})}
          agents={[]}
          {...(overrides?.runtimes ? { runtimes: overrides.runtimes } : {})}
          selection={overrides?.selection ?? { engine: 'codex', model: 'default', reasoning: 'default' }}
          permissionMode="auto"
          onRetryLoad={vi.fn()}
          onOpenSidebar={vi.fn()}
          onToggleViewer={vi.fn()}
          onRenameChat={vi.fn()}
          onChangeSelection={vi.fn()}
          onChangePermissionMode={vi.fn()}
          onSend={onSend}
          onStop={vi.fn()}
          onApprove={vi.fn()}
          onAttachmentsChange={onAttachmentsChange}
          onOpenArtifactId={vi.fn()}
          onOpenFilePath={vi.fn()}
          onOpenWebUrl={vi.fn()}
          onCopyText={vi.fn()}
          onOpenAgentSettings={vi.fn()}
          onOpenMcp={vi.fn()}
          onError={vi.fn()}
        />
      </I18nProvider>,
    );
  });
  return { onSend, onAttachmentsChange };
}

const sendButton = () => container!.querySelector<HTMLButtonElement>('.om-sa-send-btn');

const signedInRuntime: AgentRuntimeInfo = {
  id: PILOT_RUNTIME_ID, kind: 'remote-service', name: 'Cloud', status: 'online',
  agents: [{
    id: PILOT_AGENT_ID, label: 'Cloud', bin: PILOT_AGENT_ID, icon: 'cloud', website: '', installed: true, auth: 'signed-in',
    models: [{ id: 'vela/claude-haiku-5.5', label: 'Claude Haiku 5.5', source: 'cli', default: true }],
  }],
  runnableAgentIds: [PILOT_AGENT_ID],
};
const signedInSelection = {
  runtimes: [signedInRuntime],
  selection: { runtimeId: PILOT_RUNTIME_ID, engine: PILOT_AGENT_ID, model: 'vela/claude-haiku-5.5', reasoning: 'default' },
};

it.each(['', '/studio'])('keeps only the official Brand Kit for the first manual Send on %s/design', async prefix => {
  const original = location.href;
  history.replaceState(null, '', prefix + '/design');
  if (prefix) {
    document.head.insertAdjacentHTML('beforeend', renderPublicBaseMeta(createPublicBase({
      origin: location.origin, pagePrefix: prefix, apiPrefix: '/studio/_api/site',
      authPrefix: '/studio/_api/game', assetPrefix: '/studio-assets/game/test',
    })!));
    resetPublicBaseCache();
  }
  try {
    const kit = { id: 'catalog:official', kind: 'brand-kit', title: 'Official' } as const;
    const prompt = 'Design a homepage for my cafe.';
    const guest = render(prompt, undefined, { mode: 'design', attachments: [
      { ...kit, filePath: 'private', previewUrl: 'private' },
      { ...kit, id: 'catalog:  ' }, { ...kit, id: 'personal' },
    ] });
    await flush();
    leaveForLogin();
    const backup = JSON.parse(readStorage('session', DRAFT_KEY)!);
    expect(backup.attachments).toEqual([kit]);
    expect(backup.returnTo).toBe('/design');
    expect(guest.onSend).not.toHaveBeenCalled();
    cloudState.guest = false;
    const options = { ...signedInSelection, mode: 'design' as const, key: 1000 };
    const restored = render(undefined, undefined, options);
    await flush();
    expect(restored.onSend).not.toHaveBeenCalled();
    expect(restored.onAttachmentsChange).toHaveBeenCalledWith([kit]);
    const attachments = restored.onAttachmentsChange.mock.calls.at(-1)![0];
    const ready = render(undefined, undefined, { ...options, attachments });
    expect(ready.onSend).not.toHaveBeenCalled();
    await act(async () => sendButton()!.click());
    expect(ready.onSend).toHaveBeenCalledExactlyOnceWith(prompt, expect.objectContaining({
      interactionTrack: 'direct', supportsChoiceCard: false, overrideAttachments: [kit],
    }));
  } finally {
    document.head.querySelector('meta[name="od-public-base"]')?.remove();
    resetPublicBaseCache();
    history.replaceState(null, '', original);
  }
});

it.each(['in place', 'full page'])('keeps explicit Motion settings and waits for manual Send after %s sign-in', async flow => {
  const prompt = 'Show a sunrise.';
  const guest = render(prompt, undefined, { mode: 'motion', key: 1 });
  await flush();
  const toggle = () => container!.querySelector<HTMLButtonElement>('.om-sa-mode-param-trigger')!.click();
  act(toggle);
  for (const label of ['9:16', '30s']) {
    const option = [...document.querySelectorAll<HTMLButtonElement>('.om-sa-motion-settings .om-sa-popover-pill')]
      .find(button => button.textContent === label)!;
    act(() => option.click());
  }
  act(toggle);
  if (flow === 'full page') leaveForLogin();
  expect(guest.onSend).not.toHaveBeenCalled();
  cloudState.guest = false;
  const signedIn = render(undefined, undefined, { ...signedInSelection, mode: 'motion', key: flow === 'in place' ? 1 : 2 });
  await flush();
  expect(signedIn.onSend).not.toHaveBeenCalled();
  expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe(prompt);
  act(toggle);
  const selected = document.querySelectorAll('.om-sa-motion-settings .om-sa-popover-pill[aria-pressed="true"]');
  expect([...selected].map(option => option.textContent)).toEqual(['9:16', '30s', '30fps']);
  act(toggle);
  await act(async () => sendButton()!.click());
  expect(signedIn.onSend).toHaveBeenCalledExactlyOnceWith(prompt, expect.objectContaining({
    contextTags: expect.arrayContaining([
      expect.objectContaining({ optionKey: 'motionAspect', source: 'explicit', label: '9:16' }),
      expect.objectContaining({ optionKey: 'motionDuration', source: 'explicit', label: '30s' }),
    ]),
  }));
});

it('restores only explicitly selected Motion parameters when the prompt is empty', async () => {
  const guest = render(undefined, undefined, { mode: 'motion', key: 1 });
  await flush();
  leaveForLogin();
  expect(readStorage('session', DRAFT_KEY)).toBeNull();
  const toggle = () => container!.querySelector<HTMLButtonElement>('.om-sa-mode-param-trigger')!.click();
  act(toggle);
  for (const label of ['9:16', '30s']) {
    const option = [...document.querySelectorAll<HTMLButtonElement>('.om-sa-motion-settings .om-sa-popover-pill')]
      .find(button => button.textContent === label)!;
    act(() => option.click());
  }
  act(toggle);
  leaveForLogin();
  expect(guest.onSend).not.toHaveBeenCalled();
  expect(JSON.parse(readStorage('session', DRAFT_KEY)!)).toMatchObject({
    text: '', modeOptions: { motionAspect: '9:16', motionDuration: '30s' },
  });
  cloudState.guest = false;
  const signedIn = render(undefined, undefined, { ...signedInSelection, mode: 'motion', key: 2 });
  await flush();
  act(toggle);
  const selected = document.querySelectorAll('.om-sa-motion-settings .om-sa-popover-pill[aria-pressed="true"]');
  expect([...selected].map(option => option.textContent)).toEqual(['9:16', '30s', '30fps']);
  expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe('');
  expect(signedIn.onSend).not.toHaveBeenCalled();
});

it.each([10, 20, 29.99])('restores a Send draft after a %s minute sign-in retry without submitting', async minutes => {
  const prompt = 'Wait for my approval';
  const guest = render(prompt, undefined, { mode: null });
  await flush();
  await act(async () => sendButton()!.click());
  expect(guest.onSend).not.toHaveBeenCalled();
  const saved = JSON.parse(readStorage('session', DRAFT_KEY)!);
  expect(saved.text).toBe(prompt);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(saved.savedAt + minutes * 60_000);
  try {
    cloudState.guest = false;
    const signedIn = render(undefined, undefined, { ...signedInSelection, mode: null });
    await flush();
    expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe(prompt);
    expect(signedIn.onSend).not.toHaveBeenCalled();
    expect(takeGuestSendDraft()).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

it('keeps a valid backup for its original route through an unrelated composer mount', async () => {
  const original = location.href;
  try {
    history.replaceState(null, '', '/design?view=one#draft');
    saveGuestSendDraft({ text: 'My design' });
    history.replaceState(null, '', '/motion?view=one#draft');
    const other = render(undefined, undefined, { mode: 'motion' });
    await flush();
    expect(container!.textContent).not.toContain('My design');
    expect(readStorage('session', DRAFT_KEY)).toContain('My design');
    expect(other.onSend).not.toHaveBeenCalled();
    history.replaceState(null, '', '/design/?view=two#draft');
    expect(takeGuestSendDraft()).toBeNull();
    history.replaceState(null, '', '/design/?view=one#other');
    expect(takeGuestSendDraft()).toBeNull();
    history.replaceState(null, '', '/design/?view=one#draft');
    expect(takeGuestSendDraft()?.text).toBe('My design');
    expect(takeGuestSendDraft()).toBeNull();
  } finally {
    history.replaceState(null, '', original);
  }
});

it('preserves a newer edit when a valid pagehide backup arrives late', async () => {
  render('Earlier message', undefined, { mode: null, key: 1 });
  leaveForLogin();
  expect(JSON.parse(readStorage('session', DRAFT_KEY)!).text).toBe('Earlier message');
  render('Latest edit', undefined, { mode: null, key: 1 });
  cloudState.guest = false;
  const signedIn = render(undefined, undefined, { mode: null, key: 1 });
  await flush();
  expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe('Latest edit');
  expect(takeGuestSendDraft()).toBeNull();
  expect(signedIn.onSend).not.toHaveBeenCalled();
});

it('never replaces an explicit Send backup on pagehide or recreates it after logout', () => {
  render('Unsent text');
  saveGuestSendDraft({ text: 'Explicit Send', hiddenInstructions: 'Saved context' });
  const original = readStorage('session', DRAFT_KEY);
  document.body.dispatchEvent(new PageTransitionEvent('pagehide', { bubbles: true }));
  expect(readStorage('session', DRAFT_KEY)).toBe(original);
  act(() => dispatchCloudSignOutAccountChanged());
  document.body.dispatchEvent(new PageTransitionEvent('pagehide', { bubbles: true }));
  expect(readStorage('session', DRAFT_KEY)).toBeNull();
});

it('lets a cloud guest press send to sign in, keeping the prompt for the return trip', async () => {
  const { onSend } = render('Make a game like Turbo Kart');
  await flush();
  const button = sendButton()!;
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Sign in to send');
  expect(button.title).toBe('Sign in to send');

  await act(async () => { button.click(); });
  await flush();

  expect(startAccountLogin).toHaveBeenCalledTimes(1);
  expect(startAccountLogin).toHaveBeenCalledWith(expect.objectContaining({ hookId: 'studio_generate', studioId: 'game' }));
  const loginArgs = startAccountLogin.mock.calls[0]?.[0] as { entryId?: string } | undefined;
  expect(trackV2ElementClicked).toHaveBeenCalledWith(
    {
      page: 'chat',
      area: 'composer',
      element: 'sign_in',
      hook_id: 'onboarding_signin',
      entry_id: loginArgs?.entryId,
    },
    { studio: 'game', workType: 'game' },
  );
  expect(onSend).not.toHaveBeenCalled();
  expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({ text: 'Make a game like Turbo Kart', example: false });
});

it('restores the racing example on Create after sign-in without opening Game Studio or sending', async () => {
  render(undefined, undefined, { mode: null });
  await flush();
  const card = container!.querySelector<HTMLButtonElement>('.om-sa-home .om-sa-prompt-starter-card')!;
  await act(async () => { card.click(); });
  await flush();
  const text = container!.querySelector('.om-sa-composer-editor')?.textContent;
  expect(text).toContain('3D drift racer');
  await act(async () => { sendButton()!.click(); });
  await flush();
  expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
    modeId: null, gameTemplate: { id: 'apex-drift-3d' }, text,
  });
  cloudState.guest = false;
  const { onSend } = render(undefined, undefined, { mode: null });
  await flush();
  expect(container!.querySelector('.om-sa-home')).toBeTruthy();
  expect(container!.querySelector('.om-sa-game-remix-chip')?.textContent).toBe('Apex Drift 3D game');
  expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe(text);
  expect(onSend).not.toHaveBeenCalled();
});

it.each([
  ['Product launch film', 'default-featured-launch-film', 'Aesthetics'],
  ['Interactive brand site', 'default-featured-ai-site', 'Velar'],
])('restores %s on Create after sign-in without starting a task', async (label, starterId, name) => {
  render(undefined, undefined, { mode: null });
  await flush();
  const card = [...container!.querySelectorAll<HTMLButtonElement>('.om-sa-home .om-sa-prompt-starter-card')]
    .find(item => item.textContent?.includes(label))!;
  await act(async () => { card.click(); });
  await flush();
  await act(async () => { sendButton()!.click(); });
  await flush();
  expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
    modeId: null, projectStarterId: starterId, gameTemplate: null,
  });
  cloudState.guest = false;
  const { onSend } = render(undefined, undefined, { mode: null });
  await flush();
  expect(container!.querySelector('.om-sa-home .om-sa-template-chip')?.textContent).toBe(label);
  expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toContain(name);
  expect(onSend).not.toHaveBeenCalled();
});

it('keeps the picked template and its replaceable example prompt across the sign-in', async () => {
  render(undefined, template('turbo-kart', 'Turbo Kart'));
  await flush();
  expect(container!.textContent).toContain('Make a game based on Turbo Kart.');
  await act(async () => { sendButton()!.click(); });
  await flush();
  const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY)!);
  expect(saved).toMatchObject({ example: true, gameTemplate: { id: 'turbo-kart' } });

  act(() => { root!.unmount(); });
  root = createRoot(container!);
  cloudState.guest = false;
  render();
  await flush();
  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(container!.textContent).toContain('Turbo Kart');
  expect(container!.textContent).toContain('Make a game based on Turbo Kart.');

  // The restored example is still the prefilled one: picking another template replaces it.
  render(undefined, template('lantern-hop', 'Lantern Hop'));
  await flush();
  expect(container!.textContent).toContain('Make a game based on Lantern Hop.');
  expect(container!.textContent).not.toContain('Make a game based on Turbo Kart.');
});

it('puts the saved prompt back once and forgets it', async () => {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ text: 'Make a game like Turbo Kart', example: false, gameTemplate: null, savedAt: Date.now(), returnTo: '/', logoutRevision: guestLogoutRevision() }));
  cloudState.guest = false;
  render();
  await flush();
  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(container!.textContent).toContain('Make a game like Turbo Kart');
});

it('keeps a live standalone prompt when embedded login completes in place', async () => {
  render('Live prompt', undefined, { key: 1 });
  await flush();
  saveGuestSendDraft({ text: 'Redirect backup' });
  cloudState.guest = false;
  const { onSend } = render(undefined, undefined, { key: 1 });
  await flush();
  expect(readStorage('session', DRAFT_KEY)).toBeNull();
  expect(container!.textContent).toContain('Live prompt');
  expect(container!.textContent).not.toContain('Redirect backup');
  expect(onSend).not.toHaveBeenCalled();
});

it('keeps a newer prompt when the shell recovers a redirect draft after mount', async () => {
  const ready = vi.spyOn(availability, 'useGameDraftReady').mockReturnValue(false);
  try {
    render('New prompt while reconnecting', undefined, { key: 1 });
    await flush();
    saveGuestSendDraft({ text: 'Older redirect prompt' });
    ready.mockReturnValue(true);
    const { onSend } = render(undefined, undefined, { key: 1 });
    await flush();
    expect(readStorage('session', DRAFT_KEY)).toBeNull();
    expect(container!.textContent).toContain('New prompt while reconnecting');
    expect(container!.textContent).not.toContain('Older redirect prompt');
    expect(onSend).not.toHaveBeenCalled();
  } finally {
    ready.mockRestore();
  }
});

it.each(['/design', '/studio/design'])('protects newer text from a late instant preview on %s', async path => {
  const original = location.href;
  try {
    history.replaceState(null, '', path);
    render('New design', undefined, { key: 1, mode: 'design' });
    await flush();
    saveGuestSendDraft({ text: 'Old preview', instantHandoffRestore: true, hiddenInstructions: 'Old context' });
    cloudState.guest = false;
    const { onSend } = render(undefined, undefined, { key: 1, mode: 'design' });
    await flush();
    expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe('New design');
    expect(readStorage('session', DRAFT_KEY)).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  } finally {
    history.replaceState(null, '', original);
  }
});

it('keeps the plain disabled send for a signed-in visitor without a runnable Agent', async () => {
  cloudState.guest = false;
  render('Make a game like Turbo Kart');
  await flush();
  const button = sendButton()!;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-label')).toBe('Send');
  expect(button.title).toBe('');
  expect(startAccountLogin).not.toHaveBeenCalled();
});

it('shows cloud models to a cloud guest while still triggering sign-in on send button click', async () => {
  const cloudRuntime: AgentRuntimeInfo = {
    id: PILOT_RUNTIME_ID,
    kind: 'remote-service',
    name: 'Cloud',
    status: 'online',
    agents: [{
      id: PILOT_AGENT_ID,
      label: 'Cloud',
      bin: PILOT_AGENT_ID,
      icon: 'cloud',
      website: '',
      installed: true,
      auth: 'signed-in',
      models: [{ id: 'vela/claude-haiku-5.5', label: 'Claude Haiku 5.5', source: 'cli', default: true }],
    }],
    runnableAgentIds: [PILOT_AGENT_ID],
  };
  const { onSend } = render('Build a space shooter', undefined, {
    runtimes: [cloudRuntime],
    selection: { runtimeId: PILOT_RUNTIME_ID, engine: PILOT_AGENT_ID, model: 'vela/claude-haiku-5.5', reasoning: 'default' },
  });
  await flush();

  expect(container!.textContent).toContain('Claude Haiku 5.5');
  expect(container!.textContent).not.toContain('antigravity');

  const button = sendButton()!;
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Sign in to send');

  await act(async () => { button.click(); });
  await flush();

  expect(startAccountLogin).toHaveBeenCalledTimes(1);
  expect(onSend).not.toHaveBeenCalled();
});

it('opens the guest onboarding modal instead of redirecting directly when the modal host is mounted (OPEND-6463)', async () => {
  const modalRequests: EntitlementModalRequest[] = [];
  const unsubscribe = subscribeEntitlementModal(req => modalRequests.push(req));
  try {
    const { onSend } = render('Build a cozy island farming game');
    await flush();
    await act(async () => { sendButton()!.click(); });
    await flush();

    expect(startAccountLogin).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(modalRequests).toHaveLength(1);
    expect(modalRequests[0]).toMatchObject({
      mode: 'guest',
      hookId: 'studio_generate',
      attribution: { studioId: 'game' },
    });
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(modalRequests[0].preferPopup).toBeFalsy();
    expect(modalRequests[0].onAuthSuccess).toBeUndefined();
    // Confirmation alone does not leave the page.
    await act(async () => { modalRequests[0].onBeforeAuthRedirect?.(); });
    expect(readStorage('session', DRAFT_KEY)).toBeNull();
    leaveForLogin(modalRequests[0].entryId);
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
      text: 'Build a cozy island farming game',
    });
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!).autoSend).toBeUndefined();

    // A restored page keeps its live editor and discards this departure's backup.
    document.body.dispatchEvent(new PageTransitionEvent('pageshow', { bubbles: true, persisted: true }));
    await act(async () => { modalRequests[0].onAuthCancel?.(); });
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(container!.textContent).toContain('Build a cozy island farming game');
  } finally {
    unsubscribe();
  }
});

it('restores the saved prompt and requires an explicit Send even for legacy auto-send drafts', async () => {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
    text: 'Make a retro arcade shooter', returnTo: '/',
    example: false,
    gameTemplate: null,
    modeId: 'game',
    autoSend: true,
    savedAt: Date.now(), logoutRevision: guestLogoutRevision(),
  }));
  const cloudRuntime: AgentRuntimeInfo = {
    id: PILOT_RUNTIME_ID,
    kind: 'remote-service',
    name: 'Cloud',
    status: 'online',
    agents: [{
      id: PILOT_AGENT_ID,
      label: 'Cloud',
      bin: PILOT_AGENT_ID,
      icon: 'cloud',
      website: '',
      installed: true,
      auth: 'signed-in',
      models: [{ id: 'vela/claude-haiku-5.5', label: 'Claude Haiku 5.5', source: 'cli', default: true }],
    }],
    runnableAgentIds: [PILOT_AGENT_ID],
  };
  cloudState.guest = false;
  const { onSend } = render(undefined, undefined, {
    runtimes: [cloudRuntime],
    selection: { runtimeId: PILOT_RUNTIME_ID, engine: PILOT_AGENT_ID, model: 'vela/claude-haiku-5.5', reasoning: 'default' },
  });
  await flush();

  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(onSend).not.toHaveBeenCalled();
  expect(container!.textContent).toContain('Make a retro arcade shooter');
  expect(sendButton()!.disabled).toBe(false);
  await act(async () => sendButton()!.click());
  expect(onSend).toHaveBeenCalledTimes(1);
  expect(onSend).toHaveBeenCalledWith(
    'Make a retro arcade shooter',
    expect.objectContaining({ mode: 'game' }),
  );
});

it('restores the prompt without auto-submitting when the guest returns after cancelling sign-in', async () => {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
    text: 'Make a neon rhythm runner', returnTo: '/agent',
    example: false,
    gameTemplate: null,
    modeId: 'game',
    autoSend: true,
    savedAt: Date.now(), logoutRevision: guestLogoutRevision(),
  }));
  window.history.replaceState(null, '', '/agent?auth_cancelled=1');
  try {
    const cloudRuntime: AgentRuntimeInfo = {
      id: PILOT_RUNTIME_ID,
      kind: 'remote-service',
      name: 'Cloud',
      status: 'online',
      agents: [{
        id: PILOT_AGENT_ID,
        label: 'Cloud',
        bin: PILOT_AGENT_ID,
        icon: 'cloud',
        website: '',
        installed: true,
        auth: 'signed-in',
        models: [{ id: 'vela/claude-haiku-5.5', label: 'Claude Haiku 5.5', source: 'cli', default: true }],
      }],
      runnableAgentIds: [PILOT_AGENT_ID],
    };
    cloudState.guest = false;
    const { onSend } = render(undefined, undefined, {
      runtimes: [cloudRuntime],
      selection: { runtimeId: PILOT_RUNTIME_ID, engine: PILOT_AGENT_ID, model: 'vela/claude-haiku-5.5', reasoning: 'default' },
    });
    await flush();

    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    expect(container!.textContent).toContain('Make a neon rhythm runner');
  } finally {
    window.history.replaceState(null, '', '/');
  }
});

it('discards an expired sign-in backup without restoring or sending it', async () => {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
    text: 'Old prompt from yesterday', returnTo: '/',
    example: false,
    gameTemplate: null,
    modeId: 'game',
    autoSend: true,
    savedAt: Date.now() - 31 * 60_000,
  }));
  const cloudRuntime: AgentRuntimeInfo = {
    id: PILOT_RUNTIME_ID,
    kind: 'remote-service',
    name: 'Cloud',
    status: 'online',
    agents: [{
      id: PILOT_AGENT_ID,
      label: 'Cloud',
      bin: PILOT_AGENT_ID,
      icon: 'cloud',
      website: '',
      installed: true,
      auth: 'signed-in',
      models: [{ id: 'vela/claude-haiku-5.5', label: 'Claude Haiku 5.5', source: 'cli', default: true }],
    }],
    runnableAgentIds: [PILOT_AGENT_ID],
  };
  cloudState.guest = false;
  const { onSend } = render(undefined, undefined, {
    runtimes: [cloudRuntime],
    selection: { runtimeId: PILOT_RUNTIME_ID, engine: PILOT_AGENT_ID, model: 'vela/claude-haiku-5.5', reasoning: 'default' },
  });
  await flush();

  expect(onSend).not.toHaveBeenCalled();
  expect(container!.textContent).not.toContain('Old prompt from yesterday');
  expect(readStorage('session', DRAFT_KEY)).toBeNull();
});

it('holds a valid redirect draft for its own route without exposing it elsewhere', async () => {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
    text: 'Route-specific prompt', example: false, gameTemplate: null,
    modeId: 'game', returnTo: '/studios/game', savedAt: Date.now(), logoutRevision: guestLogoutRevision(),
  }));
  history.replaceState(null, '', '/agent');
  try {
    cloudState.guest = false;
    const { onSend } = render();
    await flush();
    expect(readStorage('session', DRAFT_KEY)).toContain('Route-specific prompt');
    expect(container!.textContent).not.toContain('Route-specific prompt');
    expect(onSend).not.toHaveBeenCalled();
    history.replaceState(null, '', '/studios/game');
    expect(takeGuestSendDraft()?.text).toBe('Route-specific prompt');
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(takeGuestSendDraft()).toBeNull();
  } finally {
    history.replaceState(null, '', '/');
  }
});


it.each(['popup', 'redirect'])('keeps the Motion prompt after %s sign-in and waits for another Send', async flow => {
  const requests: EntitlementModalRequest[] = [];
  const unsubscribe = subscribeEntitlementModal(request => requests.push(request));
  try {
    const prompt = '让耳机缓缓旋转，柔光扫过金属外壳。';
    const guest = render(prompt, undefined, { mode: 'motion', key: 1 });
    await flush();
    await act(async () => { sendButton()!.click(); });
    expect(guest.onSend).not.toHaveBeenCalled();
    expect(requests[0]).toMatchObject({ mode: 'guest', preferPopup: true });
    if (flow === 'redirect') {
      requests[0].onBeforeAuthRedirect?.();
      leaveForLogin(requests[0].entryId);
      expect(JSON.parse(readStorage('session', DRAFT_KEY)!)).toMatchObject({ text: prompt, modeId: 'motion' });
    }

    cloudState.guest = false;
    const signedIn = render(undefined, undefined, { mode: 'motion', key: flow === 'redirect' ? 2 : 1 });
    await flush();
    expect(container!.querySelector('.om-sa-composer-editor')?.textContent).toBe(prompt);
    expect(readStorage('session', DRAFT_KEY)).toBeNull();
    expect(signedIn.onSend).not.toHaveBeenCalled();
  } finally {
    unsubscribe();
  }
});

it('opens media sign-in in place and preserves the template model if sign-in redirects', async () => {
  const modalRequests: EntitlementModalRequest[] = [];
  const unsubscribe = subscribeEntitlementModal(request => modalRequests.push(request));
  try {
    const { onSend } = render(undefined, undefined, { mode: 'image' });
    await flush();
    const templateCard = container!.querySelector<HTMLButtonElement>('button[aria-label="Use this prompt: Paint an anime character"]')!;
    await act(async () => templateCard.click());
    await act(async () => sendButton()!.click());

    expect(onSend).not.toHaveBeenCalled();
    expect(startAccountLogin).not.toHaveBeenCalled();
    expect(modalRequests[0]).toMatchObject({ mode: 'guest', hookId: 'studio_generate', preferPopup: true });
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
    modalRequests[0].onBeforeAuthRedirect?.();
    leaveForLogin(modalRequests[0].entryId);
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
      text: expect.stringContaining('a young witch'),
      modeId: 'design',
      modeOptions: { designFormat: 'image', imageModelId: 'gpt-image-2.6-flare' },
    });
  } finally {
    unsubscribe();
  }
});

it.each(['sign-out', 'switch', 'other route', 'expired', 'future', 'missing time', 'normal'])(
  'keeps a guest draft until a matching editor or an account boundary (%s)',
  boundary => {
    const original = location.href;
    const now = Date.now();
    const savedAt = boundary === 'expired' ? now - PENDING_DRAFT_TTL_MS
      : boundary === 'future' ? now + 60_000 : boundary === 'missing time' ? undefined : now;
    try {
      setPrivateSwrIdentity(null);
      history.replaceState(null, '', boundary === 'other route' ? '/motion' : '/design');
      writeStorage('session', DRAFT_KEY, JSON.stringify({
        text: 'My draft', returnTo: '/design', savedAt, logoutRevision: guestLogoutRevision(),
      }));
      setPrivateSwrIdentity({ userId: 'first' });
      expect(readStorage('session', DRAFT_KEY)).toContain('My draft');
      if (boundary === 'other route') {
        expect(takeGuestSendDraft()).toBeNull();
        expect(readStorage('session', DRAFT_KEY)).toContain('My draft');
      }
      if (boundary === 'sign-out') dispatchCloudSignOutAccountChanged();
      if (boundary === 'switch') setPrivateSwrIdentity({ userId: 'second' });
      history.replaceState(null, '', '/design');
      expect(takeGuestSendDraft()?.text).toBe(boundary === 'normal' || boundary === 'other route' ? 'My draft' : undefined);
      expect(readStorage('session', DRAFT_KEY)).toBeNull();
      expect(takeGuestSendDraft()).toBeNull();
    } finally {
      setPrivateSwrIdentity(null);
      history.replaceState(null, '', original);
    }
  },
);

it('restores public catalog chips without private references and cancels only the original return', () => {
  const cancel = saveGuestSendDraft({ text: 'Earlier draft' });
  const template = { id: 'soft', title: 'Soft', kind: 'design-template' } as const;
  const skill = { id: 'grid', title: 'Grid', kind: 'design-skill' } as const;
  const attachments = guestAttachments([
    { ...template, filePath: 'private' }, skill, { id: 'file', kind: 'file', title: 'Private' },
  ]);
  saveGuestSendDraft({ text: 'Landing prompt', attachments });
  cancel?.();
  expect(takeGuestSendDraft()).toMatchObject({ text: 'Landing prompt', attachments: [template, skill] });
  expect(attachments[0]).not.toHaveProperty('filePath');
  expect(takeGuestSendDraft()).toBeNull();
});

it('keeps private working directories out of a guest backup', () => {
  saveGuestSendDraft({ text: 'Review the layout', modeOptions: { ...DEFAULT_MODE_COMPOSER_OPTIONS, codingWorkdir: '/private/project' } });
  expect(readStorage('session', DRAFT_KEY)).not.toContain('/private/project');
  expect(takeGuestSendDraft()?.text).toBe('Review the layout');
});

it('restores only public Motion skills using catalog metadata', () => {
  const attachments = guestAttachments([
    { id: 'three-js', kind: 'skill', title: 'Private title', filePath: 'private', prompt: 'Private prompt' },
    { id: 'private-skill', kind: 'skill', title: 'Personal skill' },
  ]);
  expect(attachments).toEqual([{ id: 'three-js', kind: 'skill', title: '3D showcase' }]);
});
