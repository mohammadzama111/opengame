// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { writeStorage } from '../gameHostBoundary/storage';
import { NearScreenIntersectionObserver } from '../hooks/intersectionObserverTestUtils';
import { I18nProvider } from '../i18n/I18n';
import { setPrivateSwrIdentity } from '../motion/swrCache';
import { subscribeStudioDraftReset } from '../motion/studioDraftSession';
import { setCachedCloudDisklessMode, setCloudAuthHint } from '../utils/cloudRuntime';
import { typeInComposer } from './motionComposer.test-utils';
import { clearSuperAgentCache } from './superAgentClient';
import { SuperAgentWorkspace } from './SuperAgentWorkspace';

it.each(['account', 'pageshow'])('retires the live guest editor when a frozen page missed sign-in, logout and a second sign-in (%s)', async resume => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('IntersectionObserver', NearScreenIntersectionObserver);
  vi.stubGlobal('fetch', async () => Response.json({ agents: [], runtimes: [], conversations: [], items: [] }));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const editor = () => container.querySelector<HTMLElement>('.om-sa-composer-editor')!;
  setCachedCloudDisklessMode(true);
  setCloudAuthHint('guest');
  setPrivateSwrIdentity(null);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    setCloudAuthHint(null);
    setCachedCloudDisklessMode(null);
    setPrivateSwrIdentity(null);
    clearSuperAgentCache();
  });
  await act(async () => root.render(
    <I18nProvider initialLocale="en">
      <SuperAgentWorkspace active chatId={null} onChatIdChange={vi.fn()}
        onOpenDesignProject={vi.fn()} onOpenMotionProject={vi.fn()} onOpenAsset={vi.fn()}
        onOpenBrandKit={vi.fn()} onOpenAgentSettings={vi.fn()} onOpenMcp={vi.fn()} />
    </I18nProvider>,
  ));
  await typeInComposer(editor(), 'Only for the first account');
  expect(editor().textContent).toBe('Only for the first account');
  const reset = vi.fn();
  onTestFinished(subscribeStudioDraftReset(reset, vi.fn()));
  writeStorage('local', 'om:studio-logout-revision', 'after-first');
  writeStorage('local', 'om:swr:v1:private-scope', 'second:workspace');
  if (resume === 'pageshow') {
    await act(async () => { document.body.dispatchEvent(new PageTransitionEvent('pageshow', { bubbles: true, persisted: true })); });
    expect(editor().textContent).toBe('');
  }
  await act(async () => {
    setCloudAuthHint('authenticated');
    setPrivateSwrIdentity({ userId: 'second', workspaceId: 'workspace' });
  });
  expect(editor().textContent).toBe('');
  expect(reset).toHaveBeenCalled();
});
