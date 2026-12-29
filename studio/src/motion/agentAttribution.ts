import { LANDING_UTM_KEYS } from '../../../tracking/landing-attribution.ts';
import { sanitizeV2EntityId, sanitizeV2ShortText } from '../../../tracking/v2/contract.ts';
import type { V2ReferrerKind } from '../../../tracking/v2/enums.ts';
import {
  readTrackingRuntimeConfigFromDocument,
  type BrowserTrackingRuntimeConfig,
} from '../../../shared/tracking-runtime-config.ts';

export interface V2FirstTouch {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  ref_share_id?: string;
  ref_work_id?: string;
  referral_code?: string;
  referrer_kind?: V2ReferrerKind;
  at?: string;
}

const FIRST = 'od_first_attribution';
const PROMOTION = 'od_registration_utm';
const CREATOR = 'od_creator_attr';
const AGENT_ORIGIN = 'https://apps.open-design.ai';
const MARKETING_HOSTS = ['open-design.ai', 'www.open-design.ai', 'go.open-design.ai', 'router.open-design.ai', 'apps.open-design.ai'];
const fields = {
  utm_source: 'utmSource', utm_medium: 'utmMedium', utm_campaign: 'utmCampaign',
  utm_content: 'utmContent', utm_term: 'utmTerm',
} as const;
type Campaign = Partial<Record<typeof fields[keyof typeof fields], string>>;
type Cookie = Record<string, unknown>;

export function isAgentLanding(): boolean {
  return typeof window !== 'undefined' && window.location?.origin === AGENT_ORIGIN &&
    /^\/agent\/?$/.test(window.location.pathname);
}

function cleanUtm(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f?#]|\b(?:access[_-]token|id[_-]token|api[_-]key|password|secret)\s*=/i.test(value)) return;
  return sanitizeV2ShortText(value, 150);
}

function cleanRef(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(value)) return;
  return sanitizeV2EntityId(value);
}

// Only copy public campaign fields. Never include navigation, OAuth or arbitrary query parameters.
export function copyAgentCampaign(target: URLSearchParams, source: URLSearchParams): void {
  for (const key of [...LANDING_UTM_KEYS, 'ref'] as const) {
    const values = source.getAll(key);
    const value = values.length === 1 && (key === 'ref' ? cleanRef(values[0]) : cleanUtm(values[0]));
    if (value) {
      if (target.get(key) !== value) target.set(key, value);
    } else if (target.has(key)) target.delete(key);
  }
}

function campaign(input: Cookie | URLSearchParams): Campaign {
  const result: Campaign = {};
  for (const key of LANDING_UTM_KEYS) {
    const value = cleanUtm(input instanceof URLSearchParams ? input.get(key) : input[fields[key]] ?? input[key]);
    if (value) result[fields[key]] = value;
  }
  return result;
}

function isCreator({ utmSource, utmMedium }: Campaign): boolean {
  return !!utmSource && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,149}$/.test(utmSource) &&
    (utmSource.startsWith('creator_') || utmMedium === 'creator');
}

function creatorCampaign(cookie: Cookie | undefined): Campaign | undefined {
  if (typeof cookie?.creatorLink !== 'string' || cookie.creatorLink.length > 480) return;
  try {
    const url = new URL(cookie.creatorLink);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
        !MARKETING_HOSTS.includes(url.hostname) || url.searchParams.get('utm_source') !== cookie.creatorSource) return;
    for (const [key, value] of url.searchParams) {
      if (!Object.hasOwn(fields, key) || value.length > 150) return;
    }
    const utm = campaign(url.searchParams);
    if (isCreator(utm)) return utm;
  } catch {
    // fail-open: A damaged marketing cookie must not prevent sign-in or a fresh acquisition.
    return undefined;
  }
}

function capturedTime(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19) ? time : NaN;
}

interface Cookies {
  read(name: string): Cookie | undefined;
  write(name: string, value: string, seconds: number): void;
  ttl: number;
}

/** AMR has independent first-visit, first-promotion and first-creator records. Never combine their fields. */
export function captureAgentAttribution(
  first: V2FirstTouch | undefined,
  cookies: Cookies,
  runtime: BrowserTrackingRuntimeConfig | null,
  landing?: { params: URLSearchParams; now: Date },
): V2FirstTouch | undefined {
  if (!isAgentLanding()) return first;
  const config = runtime ?? readTrackingRuntimeConfigFromDocument();
  if (config?.enabled === false || (config?.env && config.env !== 'production')) return first;

  // The first sign-in click can precede the route's page-view effect.
  const params = landing?.params ?? new URLSearchParams(window.location.search);
  const now = landing?.now ?? new Date();
  const nowMs = now.getTime();
  copyAgentCampaign(params, params);
  const remainingMs = (time: number) => time + cookies.ttl * 1000 - nowMs;
  const valid = (time: number) => time <= nowMs && remainingMs(time) > 0;
  const write = (name: string, value: Cookie, time: number) => {
    const seconds = Math.floor(remainingMs(time) / 1000);
    if (seconds > 0) cookies.write(name, JSON.stringify(value), seconds);
  };
  const snapshot = cookies.read(FIRST);
  const savedCreator = cookies.read(CREATOR);
  const creatorTime = capturedTime(savedCreator?.creatorTouchedAt);
  const creator = creatorCampaign(savedCreator);
  const incoming = campaign(params);
  const ref = cleanRef(params.get('ref'));
  const previousTime = capturedTime(first?.at);
  const previous = valid(previousTime) && first ? campaign({ ...first }) : {};
  const snapshotTime = capturedTime(snapshot?.capturedAt);
  const hasSnapshot = snapshot?.v === 1 && (!Number.isFinite(snapshotTime) || remainingMs(snapshotTime) > 0);
  const saved = hasSnapshot && valid(snapshotTime) ? campaign(snapshot) : {};
  const touches = [
    { utm: saved, time: snapshotTime },
    { utm: previous, time: previousTime },
    { utm: incoming, time: nowMs },
  ].filter(touch => valid(touch.time)).sort((a, b) => a.time - b.time);
  const promotion = touches.find(({ utm }) => utm.utmSource || utm.utmCampaign);
  // The pending promotion has no timestamp. Preserve it, but never use it to seed another cookie.
  if (promotion && !cookies.read(PROMOTION)) {
    write(PROMOTION, promotion.utm, promotion.time);
  }
  if (!hasSnapshot && promotion && (!first || valid(previousTime))) {
    const time = first ? previousTime : nowMs;
    write(FIRST, {
      v: 1, surface: 'cloud_web', landingHost: window.location.hostname, landingPath: window.location.pathname,
      ...(first ? previous : incoming), capturedAt: new Date(time).toISOString(),
    }, time);
  }

  const acquisition = touches.find(({ utm }) => isCreator(utm));
  if (acquisition && !(creator && creatorTime <= nowMs + 60_000 && remainingMs(creatorTime) > 0)) {
    const { utm, time } = acquisition;
    const link = new URL(window.location.pathname, AGENT_ORIGIN);
    for (const key of LANDING_UTM_KEYS) {
      const value = utm[fields[key]];
      if (value) link.searchParams.set(key, value);
    }
    if (link.href.length <= 480) {
      write(CREATOR, {
        creatorSource: utm.utmSource, creatorLink: link.href, creatorTouchedAt: new Date(time).toISOString(),
      }, time);
    }
  }

  // Current invitations own their whole campaign. Never borrow a referral from another touch.
  let utm: Campaign | undefined = incoming;
  let referral = ref;
  if (!ref && !Object.keys(incoming).length) {
    if (valid(previousTime)) referral = cleanRef(first?.referral_code);
    if (referral) {
      // The v2 event has a shorter field limit than AMR's copy of the same touch.
      utm = snapshotTime === previousTime && saved.utmSource ? saved : previous;
    } else {
      utm = (valid(creatorTime) && creator) || promotion?.utm;
    }
  }
  const handoff: V2FirstTouch = {
    ref_share_id: first?.ref_share_id, ref_work_id: first?.ref_work_id, referral_code: referral,
  };
  for (const key of LANDING_UTM_KEYS) {
    const value = utm?.[fields[key]];
    if (value) handoff[key] = value;
  }
  return handoff;
}
