// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { resetPublicBaseCache } from '../../../shared/public-base';
import { setCachedCloudDisklessMode, setCloudAuthHint } from '../utils/cloudRuntime';
import { acceptVerifiedSession, resetAccountSummaryCacheForTest } from './AccountSettings';
import { beginStudioLogin } from './hostedPopupLogin';
import { odSilentSignInFrame } from './odSilentSignIn';
import { installPrivateSession, readPrivateView, verifyPrivateSession } from './privateSession';
import { clearPrivateSwrCache } from './swrCache';
import { safeLocalStorage, safeSessionStorage } from '../utils/safeStorage';

vi.hoisted(() => {
  document.head.innerHTML = `<meta name="od-public-base" content="/studio" data-origin="${location.origin}"
    data-api="/studio" data-assets="/studio" data-auth="/studio">
    <meta name="openmotion-auth" content="guest" data-hosted-popup-origin="https://accounts.example.test"
      data-hosted-popup-issuer="https://accounts.example.test">`;
});

it.each(['fresh', 'guest', 'different account', 'workspace change'])('binds hosted continuation to the verified exchange (%s)', async mode => {
  safeLocalStorage()?.clear();
  safeSessionStorage()?.clear();
  resetPublicBaseCache();
  setCachedCloudDisklessMode(true);
  setCloudAuthHint('guest');
  const email = 'guest@example.test';
  const user = { id: 'first', appUserId: 'expected', email };
  vi.spyOn(odSilentSignInFrame, 'run').mockResolvedValue(true);
  vi.spyOn(window.location, 'assign').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input), location.href).pathname;
    if (path === '/auth/me' && mode === 'workspace change') return Response.json({ authenticated: true, user, activeWorkspace: { id: 'previous' } });
    if (path === '/auth/me') return Response.json({ errorCode: 'auth_required' }, { status: 401 });
    if (path.endsWith('/account/summary')) return Response.json({
      authenticated: true, user: mode === 'different account' ? { id: 'other', appUserId: 'another' } : user,
      activeWorkspace: { id: 'workspace' },
    });
    return Response.json({ current: { ...user, sessionId: 'session' } });
  });
  const dispose = installPrivateSession(acceptVerifiedSession);
  const options = {
    returnTo: '/agent', hookId: 'header_signin', complete: vi.fn(), cancel: vi.fn(),
    beforeRedirect: vi.fn(), disconnect: vi.fn(),
  };
  try {
    if (mode !== 'fresh') {
      verifyPrivateSession();
      await vi.waitFor(() => expect(readPrivateView().owner).not.toBeUndefined());
    }
    const attempt = beginStudioLogin(options);
    await attempt.exchange(email);
    if (mode === 'different account' || mode === 'workspace change') {
      expect(options.complete).not.toHaveBeenCalled();
      expect(options.cancel).toHaveBeenCalledOnce();
      return;
    }
    expect(options.cancel).not.toHaveBeenCalled();
    expect(options.beforeRedirect).not.toHaveBeenCalled();
    expect(options.complete).toHaveBeenCalledOnce();
    expect(options.complete).toHaveBeenCalledWith({ method: 'email', ownerEpoch: expect.any(Number) });
  } finally {
    dispose();
    clearPrivateSwrCache();
    resetAccountSummaryCacheForTest();
    setCachedCloudDisklessMode(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
