// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildBrowserTrackingRuntimeConfig } from '../../../shared/tracking-runtime-config.ts';
import { safeLocalStorage, safeSessionStorage } from '../utils/safeStorage';
import {
  appendV2AuthHandoffParams,
  captureV2AttributionFromLocation,
  configureTrackingV2,
  resetTrackingV2ForTests,
} from './trackingV2';

function clearAllCookies() {
  for (const raw of document.cookie.split(';')) {
    const name = raw.split('=')[0]?.trim();
    if (name) {
      document.cookie = `${name}=; Path=/; Max-Age=0`;
    }
  }
}

function v2RuntimeConfig() {
  return buildBrowserTrackingRuntimeConfig({
    posthogEnabled: true,
    allowlistEnabled: true,
    protocol: 'v2',
    env: 'test',
    surface: 'cloud_web',
    appVersion: '2.0.0',
    appCommit: '1234567',
    testRunId: '55555555-5555-4555-8555-555555555555',
  });
}

describe('Tracking v2 — AMR root-domain cookies & returning-browser referral handoff', () => {
  beforeEach(() => {
    resetTrackingV2ForTests();
    clearAllCookies();
    safeLocalStorage()?.clear();
    safeSessionStorage()?.clear();
    Object.defineProperty(navigator, 'doNotTrack', { value: '0', configurable: true });
  });

  afterEach(() => {
    resetTrackingV2ForTests();
    clearAllCookies();
    safeLocalStorage()?.clear();
    safeSessionStorage()?.clear();
    Object.defineProperty(navigator, 'doNotTrack', { value: '0', configurable: true });
  });

  it('writes first-touch root-domain od_registration_utm and od_creator_attr cookies on https://apps.open-design.ai creator landings without leaking ref into creatorLink', () => {
    const originalLocation = window.location;
    const originalCookieDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    const writtenCookies: string[] = [];
    let cookieStore = '';
    const mockUrl = new URL(
      'https://apps.open-design.ai/agent?utm_source=youtube&utm_medium=creator&utm_campaign=test&utm_content=test11&ref=0f7f422d29904df3a1765acb0bb4cfba',
    );
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: mockUrl.href,
        origin: mockUrl.origin,
        protocol: mockUrl.protocol,
        hostname: mockUrl.hostname,
        port: '',
        pathname: mockUrl.pathname,
        search: mockUrl.search,
        hash: '',
      },
    });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => cookieStore,
      set: (value: string) => {
        writtenCookies.push(value);
        const pair = value.split(';')[0] ?? '';
        cookieStore = cookieStore ? `${cookieStore}; ${pair}` : pair;
      },
    });
    const readJson = (name: string) => {
      const prefix = `${name}=`;
      const match = cookieStore.split(';').map(p => p.trim()).find(p => p.startsWith(prefix));
      return match ? JSON.parse(decodeURIComponent(match.slice(prefix.length))) : null;
    };
    try {
      configureTrackingV2(v2RuntimeConfig());
      const t0 = new Date('2026-12-29T04:00:00.000Z');
      const captured = captureV2AttributionFromLocation(mockUrl.search, '', t0);
      expect(captured.referralCode).toBe('0f7f422d29904df3a1765acb0bb4cfba');

      const regWrite = writtenCookies.find(c => c.startsWith('od_registration_utm='));
      const creatorWrite = writtenCookies.find(c => c.startsWith('od_creator_attr='));
      expect(regWrite).toContain('Domain=open-design.ai');
      expect(regWrite).toContain('Secure');
      expect(creatorWrite).toContain('Domain=open-design.ai');
      expect(creatorWrite).toContain('Secure');

      expect(readJson('od_registration_utm')).toEqual({
        utmSource: 'youtube',
        utmMedium: 'creator',
        utmCampaign: 'test',
        utmContent: 'test11',
      });
      expect(readJson('od_creator_attr')).toEqual({
        creatorSource: 'youtube',
        creatorLink:
          'https://apps.open-design.ai/agent?utm_source=youtube&utm_medium=creator&utm_campaign=test&utm_content=test11',
        creatorTouchedAt: t0.toISOString(),
      });
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      if (originalCookieDesc) Object.defineProperty(document, 'cookie', originalCookieDesc);
      else delete (document as { cookie?: string }).cookie;
    }
  });

  it('preserves visit utm_* and ref for returning browsers with a direct od_first_touch cookie across SPA navigation and replaces sequential ref cleanly', () => {
    configureTrackingV2(v2RuntimeConfig());

    document.cookie = `od_first_touch=${encodeURIComponent(JSON.stringify({ referrer_kind: 'direct', at: '2026-12-20T00:00:00.000Z' }))}; Path=/`;

    const nowMs = Date.now();
    const t1 = new Date(nowMs - 5 * 60 * 1000);
    const landed = captureV2AttributionFromLocation(
      '?utm_source=youtube&utm_medium=creator&utm_campaign=test&utm_content=test11&ref=0f7f422d29904df3a1765acb0bb4cfba',
      '',
      t1,
    );
    expect(landed.utmSource).toBe('youtube');
    expect(landed.referralCode).toBe('0f7f422d29904df3a1765acb0bb4cfba');

    const t2 = new Date(nowMs - 2 * 60 * 1000);
    const afterNav = captureV2AttributionFromLocation('', '', t2);
    expect(afterNav.utmSource).toBe('youtube');
    expect(afterNav.referralCode).toBe('0f7f422d29904df3a1765acb0bb4cfba');

    const params = new URLSearchParams();
    appendV2AuthHandoffParams(params, { hookId: 'header_signin', entryId: 'entry_ret' });
    expect(params.get('utm_source')).toBe('youtube');
    expect(params.get('utm_medium')).toBe('creator');
    expect(params.get('utm_campaign')).toBe('test');
    expect(params.get('utm_content')).toBe('test11');
    expect(params.get('ref')).toBe('0f7f422d29904df3a1765acb0bb4cfba');

    const t3 = new Date(nowMs - 60 * 1000);
    captureV2AttributionFromLocation('?ref=second_inviter_ref', '', t3);
    const params2 = new URLSearchParams();
    appendV2AuthHandoffParams(params2, { hookId: 'header_signin', entryId: 'entry_ret2' });
    expect(params2.get('ref')).toBe('second_inviter_ref');
  });

  it('backfills missing od_registration_utm and od_creator_attr from unexpired pre-rollout od_first_touch while preserving remaining TTL and honoring DNT', () => {
    const originalLocation = window.location;
    const originalCookieDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    const writtenCookies: string[] = [];
    const now = new Date('2026-12-29T10:00:00.000Z');
    const touchedAt = new Date(now.getTime() - 25 * 24 * 60 * 60 * 1000).toISOString();
    let cookieStore = `od_first_touch=${encodeURIComponent(
      JSON.stringify({
        utm_source: 'youtube',
        utm_medium: 'creator',
        utm_campaign: 'legacy',
        referrer_kind: 'other',
        at: touchedAt,
      }),
    )}`;
    const mockUrl = new URL('https://apps.open-design.ai/studio/demo');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: mockUrl.href,
        origin: mockUrl.origin,
        protocol: mockUrl.protocol,
        hostname: mockUrl.hostname,
        port: '',
        pathname: mockUrl.pathname,
        search: '',
        hash: '',
      },
    });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => cookieStore,
      set: (value: string) => {
        writtenCookies.push(value);
        const pair = value.split(';')[0] ?? '';
        cookieStore = cookieStore ? `${cookieStore}; ${pair}` : pair;
      },
    });
    try {
      configureTrackingV2(v2RuntimeConfig());
      captureV2AttributionFromLocation('', '', now);
      const regWrite = writtenCookies.find(c => c.startsWith('od_registration_utm='));
      const creatorWrite = writtenCookies.find(c => c.startsWith('od_creator_attr='));
      expect(regWrite).toBeDefined();
      expect(creatorWrite).toBeDefined();
      const maxAgeMatch = /Max-Age=(\d+)/.exec(regWrite ?? '');
      expect(Number(maxAgeMatch?.[1])).toBeGreaterThan(4 * 24 * 60 * 60);
      expect(Number(maxAgeMatch?.[1])).toBeLessThanOrEqual(5 * 24 * 60 * 60);

      const dntStart = writtenCookies.length;
      Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
      safeSessionStorage()?.clear();
      captureV2AttributionFromLocation('?utm_source=x&utm_medium=creator&ref=dnt_ref', '', now);
      expect(writtenCookies.length).toBe(dntStart);
      expect(safeSessionStorage()?.getItem('od_v2_visit_ref')).toBeNull();
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      if (originalCookieDesc) Object.defineProperty(document, 'cookie', originalCookieDesc);
      else delete (document as { cookie?: string }).cookie;
    }
  });

  it('prevents protocol-relative landing paths from escaping the creator host and ignores non-string od_first_touch fields without throwing', () => {
    const originalLocation = window.location;
    const originalCookieDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    let cookieStore = `od_first_touch=${encodeURIComponent(
      JSON.stringify({ utm_source: 12345, utm_medium: { bad: true }, referral_code: ['nope'] }),
    )}`;
    const mockUrl = new URL('https://apps.open-design.ai//attacker.example?utm_source=creator_safe&utm_medium=creator');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: mockUrl.href,
        origin: mockUrl.origin,
        protocol: mockUrl.protocol,
        hostname: mockUrl.hostname,
        port: '',
        pathname: '//attacker.example',
        search: mockUrl.search,
        hash: '',
      },
    });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => cookieStore,
      set: (value: string) => {
        const pair = value.split(';')[0] ?? '';
        cookieStore = cookieStore ? `${cookieStore}; ${pair}` : pair;
      },
    });
    const readJson = (name: string) => {
      const prefix = `${name}=`;
      const match = cookieStore.split(';').map(p => p.trim()).find(p => p.startsWith(prefix));
      return match ? JSON.parse(decodeURIComponent(match.slice(prefix.length))) : null;
    };
    try {
      configureTrackingV2(v2RuntimeConfig());
      expect(() => captureV2AttributionFromLocation(mockUrl.search, '', new Date('2026-12-29T10:00:00.000Z'))).not.toThrow();
      expect(readJson('od_creator_attr')).toMatchObject({
        creatorSource: 'creator_safe',
        creatorLink: 'https://apps.open-design.ai/?utm_source=creator_safe&utm_medium=creator',
      });
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      if (originalCookieDesc) Object.defineProperty(document, 'cookie', originalCookieDesc);
      else delete (document as { cookie?: string }).cookie;
    }
  });

  it('keeps UTM and ref coherent from the active creator visit without stitching an older first-touch UTM', () => {
    configureTrackingV2(v2RuntimeConfig());

    // Returning browser with an earlier paid-search first touch
    document.cookie = `od_first_touch=${encodeURIComponent(
      JSON.stringify({
        utm_source: 'google',
        utm_medium: 'cpc',
        utm_campaign: 'old_search',
        at: '2026-12-20T00:00:00.000Z',
      }),
    )}; Path=/`;

    const nowMs = Date.now();
    captureV2AttributionFromLocation(
      '?utm_source=youtube&utm_medium=creator&utm_campaign=creator_launch&ref=creator_b_ref',
      '',
      new Date(nowMs - 60 * 1000),
    );
    const params = new URLSearchParams();
    appendV2AuthHandoffParams(params, { hookId: 'header_signin', entryId: 'entry_coherent' });
    expect(params.get('utm_source')).toBe('youtube');
    expect(params.get('utm_medium')).toBe('creator');
    expect(params.get('utm_campaign')).toBe('creator_launch');
    expect(params.get('ref')).toBe('creator_b_ref');

    // A fresh visit with only a ref must not stitch the older google/cpc UTM onto it
    resetTrackingV2ForTests();
    safeSessionStorage()?.clear();
    configureTrackingV2(v2RuntimeConfig());
    captureV2AttributionFromLocation('?ref=only_ref_b', '', new Date(nowMs));
    const refOnlyParams = new URLSearchParams();
    appendV2AuthHandoffParams(refOnlyParams, { hookId: 'header_signin', entryId: 'entry_ref_only' });
    expect(refOnlyParams.get('ref')).toBe('only_ref_b');
    expect(refOnlyParams.get('utm_source')).toBeNull();
    expect(refOnlyParams.get('utm_medium')).toBeNull();
  });
});
