import { readLoginInvitation } from '../../../tracking/landing-attribution.ts';
import { appendLoginCampaign } from '../motion/loginReferral';
import { isRequestTimeoutError, runWithRequestTimeout } from '../motion/requestTimeout';
import { hostedPopupApi } from '../utils/hostedPopup';
import { publicUrl } from '../utils/publicBase';

const providerOrigins = {
  google: 'https://accounts.google.com',
  github: 'https://github.com',
  apple: 'https://appleid.apple.com',
};
export type Provider = keyof typeof providerOrigins;
export const socialProviders = Object.keys(providerOrigins) as Provider[];

/** Reuse the normalized handoff fields without forwarding Studio navigation parameters. */
export function signInAttribution(params: URLSearchParams, attemptId?: string) {
  // Match the hosted login route even when the browser opts out of attribution.
  const query = new URLSearchParams({ surface: 'cloud_web' });
  if (params.get('tracking') === 'off') return query;
  const hook = params.get('hook_id');
  const entry = params.get('entry_id');
  if (hook && entry) {
    query.set('hook_id', hook);
    query.set('entry_id', entry);
    query.set('attempt_id', attemptId ?? crypto.randomUUID());
  }
  const studio = params.get('studio');
  if (studio) query.set('studio', studio);
  const workType = params.get('work_type');
  if (workType) query.set('work_type', workType);
  appendLoginCampaign(query, params);
  return query;
}

export class ProviderNetworkError extends Error {}

// A dialog can retry a provider or switch to email. Share one capture across all its requests.
const invitations = new WeakMap<AbortSignal, { body: string; pending: Promise<void> }>();

export function hostedPopupClient(signal: AbortSignal, fetcher: typeof fetch = fetch, dialogSignal = signal) {
  type Endpoint = 'v1/auth/providers' | 'auth/account/resolve' | 'auth/sign-in/social' | 'v1/public/referral-visits';
  async function request(path: Endpoint, body?: object, query?: URLSearchParams) {
    const capture = path === 'v1/public/referral-visits';
    if (!hostedPopupApi || signal.aborted) throw new Error('Login unavailable');
    const suffix = query?.size ? '?' + query.toString() : '';
    return runWithRequestTimeout(async requestSignal => {
      const response = await fetcher(`${hostedPopupApi}/api/${path}${suffix}`, {
        credentials: 'include', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
        signal: requestSignal,
        ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      });
      if (!response.ok || requestSignal.aborted) throw new Error('Login unavailable');
      if (!capture) return response.json();
    }, capture ? 2500 : 12_000, capture ? dialogSignal : signal);
  }
  function captureInvitation(query: URLSearchParams) {
    const invitation = readLoginInvitation(query);
    if (!invitation || dialogSignal.aborted) return;
    const body = JSON.stringify(invitation);
    const previous = invitations.get(dialogSignal);
    if (previous?.body === body) return previous.pending;
    // The signed capture cookie is host-only. Use the same issuer and credentials as registration.
    const pending = request('v1/public/referral-visits', invitation).catch(() => {
      // fail-open: An unavailable referral service must not block sign-in.
    });
    invitations.set(dialogSignal, { body, pending });
    return pending;
  }
  return {
    captureInvitation,
    async providers() {
      try {
        return await request('v1/auth/providers');
      } catch (error) {
        if (error instanceof TypeError || isRequestTimeoutError(error) || (error instanceof DOMException && error.name === 'AbortError')) {
          throw new ProviderNetworkError();
        }
        throw error;
      }
    },
    async account(expectedEmail?: string) {
      const { current: account } = await request('auth/account/resolve');
      if (typeof account?.appUserId !== 'string' || !account.appUserId || typeof account.sessionId !== 'string' || !account.sessionId ||
          (expectedEmail !== undefined && (!expectedEmail.trim() || account.email?.trim().toLowerCase() !== expectedEmail.trim().toLowerCase()))) {
        throw new Error('No matching account');
      }
      return { appUserId: account.appUserId as string, sessionId: account.sessionId as string };
    },
    async authorization(provider: Provider, callback: URL, attemptId: string) {
      const errorCallbackURL = new URL(publicUrl('/auth/popup-error/' + attemptId), location.origin).href;
      const query = signInAttribution(callback.searchParams);
      if (query.has('ref')) await captureInvitation(query);
      const result = await request('auth/sign-in/social', {
        provider, callbackURL: callback.href, errorCallbackURL,
      }, query);
      const url = new URL(result.url);
      if (url.origin !== providerOrigins[provider] || url.username || url.password) throw new Error('Invalid provider');
      return url.href;
    },
    async cancel(id: string) {
      await runWithRequestTimeout(requestSignal => fetcher(publicUrl('/auth/popup-cancel'), {
        method: 'POST', headers: { 'x-studio-popup-id': id }, credentials: 'same-origin',
        cache: 'no-store', redirect: 'error', signal: requestSignal,
      }), 3000, signal);
    },
    async ready(id: string) {
      return runWithRequestTimeout(async requestSignal => {
        const response = await fetcher(publicUrl('/auth/session'), {
          headers: { 'x-studio-popup-id': id }, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          signal: requestSignal,
        });
        return response.ok && (await response.json()).popupReady === true;
      }, 8000, signal);
    },
  };
}
