// @vitest-environment happy-dom
// @vitest-environment-options {"url":"https://apps.open-design.ai/agent"}
import { afterEach, expect, it, vi } from 'vitest';
import { safeLocalStorage, safeSessionStorage } from '../utils/safeStorage';
import { captureV2AttributionFromLocation, resetTrackingV2ForTests, setTrackingV2Enabled } from './trackingV2';
import { collectOneTapAttribution, persistOneTapLandingAttribution } from './googleOneTap';
import { buildLoginUrl } from './accountLogin';
import { beginStudioLogin } from './hostedPopupLogin';
import { directEmail } from '../api/directEmail';
import { signInAttribution, hostedPopupClient } from '../api/hostedPopup';

vi.mock('../utils/hostedPopup', async original => ({
  ...await original<typeof import('../utils/hostedPopup')>(), hostedPopupApi: 'https://accounts.example.test',
}));

afterEach(() => {
  history.replaceState(null, '', '/agent');
  safeSessionStorage()?.clear();
  safeLocalStorage()?.clear();
  resetTrackingV2ForTests();
  vi.unstubAllGlobals();
  for (const cookie of document.cookie.split(';')) {
    const key = cookie.split('=')[0].trim();
    document.cookie = key + '=; Max-Age=0; Path=/';
    document.cookie = key + '=; Max-Age=0; Domain=.open-design.ai; Path=/';
  }
});

const referralUrl = 'https://accounts.example.test/api/v1/public/referral-visits';
const campaign = { ref: 'invite_b', utm_source: 'stream', utm_medium: 'creator', utm_campaign: 'launch', utm_content: 'clip', utm_term: 'test' };

it.each(['/agent', '/studio/agent'])('keeps one campaign on hosted email and social requests after cleanup at %s', async path => {
  history.replaceState(null, '', path + '?' + new URLSearchParams(campaign));
  captureV2AttributionFromLocation();
  history.replaceState(null, '', path);
  const attempt = beginStudioLogin({
    returnTo: path, hookId: 'studio_generate', entryId: 'trigger',
    complete: vi.fn(), cancel: vi.fn(), disconnect: vi.fn(), beforeRedirect: vi.fn(),
  });
  const queries: URLSearchParams[] = [];
  let captures = 0;
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.href === referralUrl) {
      captures++;
      return Response.json({});
    }
    queries.push(url.searchParams);
    return Response.json({ kind: 'password', url: 'https://github.com/' });
  };
  try {
    const login = new URL(buildLoginUrl(path, { hookId: 'studio_generate', entryId: 'trigger', popup: true }), location.origin);
    await hostedPopupClient(new AbortController().signal, fetcher, attempt.signal).authorization('github', login, 'attempt');
    const { transport } = directEmail(attempt, fetcher);
    const address = { email: 'fixture', turnstileToken: 'fixture' };
    await transport.start({ ...address, locale: 'en', resend: false });
    await transport.password({ ...address, password: 'fixture' });
    expect(captures).toBe(1);
    expect(queries).toHaveLength(3);
    for (const query of queries) {
      expect(Object.fromEntries(query)).toEqual({
        surface: 'cloud_web', ...campaign, entry_id: 'trigger', hook_id: 'onboarding_signin', attempt_id: expect.any(String),
      });
    }
    expect(queries[1].get('attempt_id')).toBe(queries[2].get('attempt_id'));
    expect(collectOneTapAttribution()).toMatchObject({
      referralCode: campaign.ref, attribution: {
        utmSource: campaign.utm_source, utmMedium: campaign.utm_medium, utmCampaign: campaign.utm_campaign,
        utmContent: campaign.utm_content, utmTerm: campaign.utm_term,
      },
    });
  } finally {
    attempt.abort();
  }
});

it('rejects duplicate and malformed hosted fields and honors suppression', () => {
  const params = new URLSearchParams('ref=a&ref=b&utm_source=ok&utm_term=x&utm_term=y&utm_content=bad%40value&returnTo=/agent');
  expect(Object.fromEntries(signInAttribution(params))).toEqual({ surface: 'cloud_web', utm_source: 'ok' });
  params.set('tracking', 'off');
  expect(Object.fromEntries(signInAttribution(params))).toEqual({ surface: 'cloud_web' });
});

it('uses only the current FedCM campaign before capture and after URL cleanup', () => {
  safeLocalStorage()?.setItem('od_attr', JSON.stringify({ ref: 'old', utm_medium: 'creator' }));
  history.replaceState(null, '', '/agent?utm_source=next&utm_term=bad%40value');
  for (const cleaned of [false, true]) {
    if (cleaned) {
      persistOneTapLandingAttribution();
      history.replaceState(null, '', '/agent');
    }
    const result = collectOneTapAttribution();
    expect(result.referralCode).toBeUndefined();
    expect(result.attribution).toEqual({ utmSource: 'next', landingPath: '/agent' });
  }
});

it('keeps FedCM invitations tab-local and expires them with the visit', () => {
  history.replaceState(null, '', '/agent?' + new URLSearchParams(campaign));
  persistOneTapLandingAttribution();
  history.replaceState(null, '', '/agent');
  expect(collectOneTapAttribution().referralCode).toBe(campaign.ref);
  expect(safeLocalStorage()?.getItem('om_onetap_attribution_v1') ?? '').not.toContain(campaign.ref);
  safeSessionStorage()?.setItem('od_v2_visit_ts', '1');
  expect(collectOneTapAttribution().referralCode).toBeUndefined();
});

it('suppresses FedCM campaign fields when the browser opts out', () => {
  vi.stubGlobal('navigator', { globalPrivacyControl: true });
  history.replaceState(null, '', '/agent?' + new URLSearchParams(campaign));
  persistOneTapLandingAttribution();
  const result = collectOneTapAttribution();
  expect(result.referralCode).toBeUndefined();
  expect(result.attribution.utmSource).toBeUndefined();
});

it.each(['doNotTrack', 'globalPrivacyControl', 'optOut'])('removes nested attribution before social sign-in under %s', async privacy => {
  history.replaceState(null, '', '/agent?mode=design&ref=inv&shareId=id&channel=qr&utm_source=creator_x&od_ref_share=old#compose');
  if (privacy === 'optOut') setTrackingV2Enabled(false);
  else vi.stubGlobal('navigator', { [privacy]: privacy === 'doNotTrack' ? '1' : true });
  const callback = new URL(buildLoginUrl(undefined, { popup: true }), location.origin);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ url: 'https://github.com/' }));
  await hostedPopupClient(new AbortController().signal, fetcher).authorization('github', callback, 'attempt');
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, init] = fetcher.mock.calls[0];
  expect(new URL(String(url)).search).toBe('?surface=cloud_web');
  const sent = new URL(JSON.parse(String(init?.body)).callbackURL);
  expect(sent.searchParams.get('returnTo')).toBe('/agent?mode=design#compose');
  expect(sent.searchParams.get('tracking')).toBe('off');
});

it.each(['social', 'email'])('captures once before hosted %s registration and tolerates a failed capture', async provider => {
  history.replaceState(null, '', '/agent?ref=invite_b&channel=social&shareId=post.1&utm_source=creator_demo');
  const attempt = beginStudioLogin({
    returnTo: '/agent', hookId: 'studio_generate', complete: vi.fn(), cancel: vi.fn(), disconnect: vi.fn(), beforeRedirect: vi.fn(),
  });
  const urls: string[] = [];
  let captureInit: RequestInit | undefined;
  const capture = Promise.withResolvers<Response>();
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    urls.push(url.href);
    if (url.href === referralUrl) {
      captureInit = init;
      return capture.promise;
    }
    return Response.json({ kind: 'register', stage: url.pathname.endsWith('/verify') ? 'profile' : 'verify',
      email: 'signup', needsName: false, flowId: 'flow', url: 'https://github.com/' });
  };
  try {
    const { transport } = directEmail(attempt, fetcher);
    const authorize = () => hostedPopupClient(attempt.signal, fetcher).authorization('github', new URL(buildLoginUrl(), location.origin), 'attempt');
    const pending = provider === 'social' ? authorize() : transport.start({ email: 'signup', locale: 'en', resend: false, turnstileToken: 'fixture' });
    expect(urls).toEqual([referralUrl]);
    expect(captureInit).toMatchObject({ credentials: 'include', method: 'POST', referrerPolicy: 'no-referrer' });
    expect(JSON.parse(String(captureInit?.body))).toEqual({ ref: 'invite_b', shareId: 'post.1', channel: 'social' });
    if (provider === 'social') capture.reject(new TypeError('offline'));
    else capture.resolve(Response.json({ status: 'active' }));
    await pending;
    if (provider === 'social') await authorize();
    else {
      await transport.verify({ otp: 'fixture' });
      await transport.complete({ password: 'fixture', name: 'fixture' });
    }
    expect(urls.filter(url => url === referralUrl)).toHaveLength(1);
    const last = new URL(urls.at(-1)!);
    expect(last.pathname.endsWith(provider === 'social' ? '/sign-in/social' : '/email-flow/complete')).toBe(true);
    expect(Object.fromEntries(last.searchParams)).toMatchObject({ ref: 'invite_b', shareId: 'post.1', channel: 'social' });
  } finally {
    attempt.abort();
  }
});

it('bounds a stalled capture and registers a changed invitation without stale metadata', async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const bodies: unknown[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input) !== referralUrl) return Response.json({ url: 'https://github.com/' });
    bodies.push(JSON.parse(String(init?.body)));
    if (bodies.length === 1) return new Promise<Response>(() => {});
    return Response.json({});
  };
  const client = hostedPopupClient(controller.signal, fetcher);
  const authorize = () => client.authorization('github', new URL(buildLoginUrl(), location.origin), 'attempt');
  try {
    history.replaceState(null, '', '/agent?ref=one&shareId=post&channel=copy');
    const pending = authorize();
    await vi.advanceTimersByTimeAsync(2500);
    await expect(pending).resolves.toBe('https://github.com/');
    history.replaceState(null, '', '/agent?ref=two');
    await authorize();
    expect(bodies).toEqual([{ ref: 'one', shareId: 'post', channel: 'copy' }, { ref: 'two' }]);
  } finally {
    controller.abort();
    vi.useRealTimers();
  }
});
