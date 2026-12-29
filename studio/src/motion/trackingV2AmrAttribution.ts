import {
  sanitizeV2EntityId,
  sanitizeV2ShortText,
  sanitizeV2Uuid,
} from '../../../tracking/v2/contract.ts';
import { safeSessionStorage } from '../utils/safeStorage';

const THIRTY_DAYS_SEC = 30 * 24 * 60 * 60;
const VISIT_INACTIVITY_MS = 30 * 60 * 1000;
const VISIT_ID_STORAGE_KEY = 'od_v2_visit_id';
const VISIT_TS_STORAGE_KEY = 'od_v2_visit_ts';
const VISIT_DAY_STORAGE_KEY = 'od_v2_visit_day';
const VISIT_UTM_STORAGE_KEY = 'od_v2_visit_utm';
const VISIT_REF_STORAGE_KEY = 'od_v2_visit_ref';
const REGISTRATION_PROMOTION_COOKIE = 'od_registration_utm';
const CREATOR_ATTR_COOKIE = 'od_creator_attr';
const CREATOR_SOURCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,149}$/;
const MAX_CREATOR_LINK_LENGTH = 480;
const CREATOR_MARKETING_HOSTS = new Set([
  'open-design.ai',
  'www.open-design.ai',
  'go.open-design.ai',
  'router.open-design.ai',
  'apps.open-design.ai',
]);

export interface AmrUtmTuple {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export interface AmrFirstTouchLike extends AmrUtmTuple {
  ref_share_id?: string;
  ref_work_id?: string;
  referral_code?: string;
  at?: string;
}

export interface AmrLastTouchLike {
  ref_share_id?: string;
  ref_work_id?: string;
}

export interface AmrVisitUtmLike {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
}

export interface AmrCookieOps {
  readCookie: (name: string) => string | undefined;
  writeCookie: (name: string, value: string, maxAgeSeconds: number) => void;
}

interface VisitScopedUtmRecord extends AmrVisitUtmLike {
  visitId: string;
}

interface VisitScopedRef {
  visitId: string;
  referralCode: string;
}

let memoryVisitUtm: VisitScopedUtmRecord | null = null;
let memoryVisitRef: VisitScopedRef | null = null;

export function resetVisitScopedAttributionForTests(): void {
  memoryVisitUtm = null;
  memoryVisitRef = null;
}

export function readVisitScopedUtm(visitId: string): AmrVisitUtmLike | undefined {
  let stored: VisitScopedUtmRecord | null = memoryVisitUtm;
  try {
    const storage = safeSessionStorage();
    if (storage) {
      const raw = storage.getItem(VISIT_UTM_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.visitId === 'string') {
          stored = {
            visitId: parsed.visitId,
            utmSource: typeof parsed.utmSource === 'string' ? sanitizeV2ShortText(parsed.utmSource, 128) : undefined,
            utmMedium: typeof parsed.utmMedium === 'string' ? sanitizeV2ShortText(parsed.utmMedium, 128) : undefined,
            utmCampaign: typeof parsed.utmCampaign === 'string' ? sanitizeV2ShortText(parsed.utmCampaign, 128) : undefined,
            utmContent: typeof parsed.utmContent === 'string' ? sanitizeV2ShortText(parsed.utmContent, 128) : undefined,
            utmTerm: typeof parsed.utmTerm === 'string' ? sanitizeV2ShortText(parsed.utmTerm, 128) : undefined,
          };
        }
      }
    }
  } catch {
    // fail-open: fall back to in-memory visit UTM state when storage read or JSON parse fails.
  }
  if (!stored) return undefined;
  if (stored.visitId !== visitId) {
    memoryVisitUtm = null;
    try {
      safeSessionStorage()?.removeItem(VISIT_UTM_STORAGE_KEY);
    } catch {
      // fail-open: stale visit UTM cleanup is best-effort under storage restrictions.
    }
    return undefined;
  }
  memoryVisitUtm = stored;
  return {
    utmSource: stored.utmSource,
    utmMedium: stored.utmMedium,
    utmCampaign: stored.utmCampaign,
    utmContent: stored.utmContent,
    utmTerm: stored.utmTerm,
  };
}

export function writeVisitScopedUtm(record: VisitScopedUtmRecord): void {
  memoryVisitUtm = record;
  try {
    safeSessionStorage()?.setItem(VISIT_UTM_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // fail-open: visit UTM persistence is best-effort under storage restrictions.
  }
}

function localCalendarDay(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function readExistingActiveVisitId(
  memoryVisit: { id: string; lastActiveMs: number; day: string } | null,
  now: Date = new Date(),
): string | undefined {
  const nowMs = now.getTime();
  const today = localCalendarDay(now);
  let storedId = memoryVisit?.id;
  let storedTs = memoryVisit?.lastActiveMs;
  let storedDay = memoryVisit?.day;

  try {
    const storage = safeSessionStorage();
    if (storage) {
      const sId = sanitizeV2Uuid(storage.getItem(VISIT_ID_STORAGE_KEY) ?? undefined);
      const sTs = Number(storage.getItem(VISIT_TS_STORAGE_KEY) ?? '');
      const sDay = storage.getItem(VISIT_DAY_STORAGE_KEY) ?? '';
      if (sId && Number.isFinite(sTs) && sDay) {
        storedId = sId;
        storedTs = sTs;
        storedDay = sDay;
      }
    }
  } catch {
    // fail-open: fall back to in-memory visit state when browser storage is unavailable.
  }

  if (!storedId || !storedTs || !storedDay || storedDay !== today || nowMs - storedTs >= VISIT_INACTIVITY_MS) {
    return undefined;
  }
  return storedId;
}

export function readVisitScopedRef(visitId: string): string | undefined {
  let stored: VisitScopedRef | null = memoryVisitRef;
  try {
    const storage = safeSessionStorage();
    if (storage) {
      const raw = storage.getItem(VISIT_REF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const code = typeof parsed?.referralCode === 'string' ? sanitizeV2EntityId(parsed.referralCode) : undefined;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.visitId === 'string' && code) {
          stored = { visitId: parsed.visitId, referralCode: code };
        }
      }
    }
  } catch {
    // fail-open: fall back to in-memory visit referral state when storage read or JSON parse fails.
  }
  if (!stored) return undefined;
  if (stored.visitId !== visitId) {
    memoryVisitRef = null;
    try {
      safeSessionStorage()?.removeItem(VISIT_REF_STORAGE_KEY);
    } catch {
      // fail-open: stale visit referral cleanup is best-effort under storage restrictions.
    }
    return undefined;
  }
  memoryVisitRef = stored;
  return stored.referralCode;
}

export function persistOrReadVisitScopedRef(visitId: string, incomingRef: string | undefined): string | undefined {
  if (incomingRef) {
    const record: VisitScopedRef = { visitId, referralCode: incomingRef };
    memoryVisitRef = record;
    try {
      safeSessionStorage()?.setItem(VISIT_REF_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // fail-open: visit referral persistence is best-effort when storage quota or privacy mode blocks writes.
    }
    return incomingRef;
  }
  return readVisitScopedRef(visitId);
}

function sanitizeUtmField(raw: unknown): string | undefined {
  return typeof raw === 'string' ? sanitizeV2ShortText(raw.trim() || undefined, 128) : undefined;
}

function sanitizeUtmTuple(utm: AmrUtmTuple | undefined): AmrUtmTuple {
  if (!utm) return {};
  const utm_source = sanitizeUtmField(utm.utm_source);
  const utm_medium = sanitizeUtmField(utm.utm_medium);
  const utm_campaign = sanitizeUtmField(utm.utm_campaign);
  const utm_content = sanitizeUtmField(utm.utm_content);
  const utm_term = sanitizeUtmField(utm.utm_term);
  return {
    ...(utm_source ? { utm_source } : {}),
    ...(utm_medium ? { utm_medium } : {}),
    ...(utm_campaign ? { utm_campaign } : {}),
    ...(utm_content ? { utm_content } : {}),
    ...(utm_term ? { utm_term } : {}),
  };
}

function hasAnyUtm(utm: AmrUtmTuple | undefined): boolean {
  const clean = sanitizeUtmTuple(utm);
  return Boolean(
    clean.utm_source || clean.utm_medium || clean.utm_campaign || clean.utm_content || clean.utm_term,
  );
}

function computeRemainingTtlSec(touchedAtIso: string | undefined, nowMs: number): number {
  if (!touchedAtIso) return THIRTY_DAYS_SEC;
  const touchedMs = Date.parse(touchedAtIso);
  if (!Number.isFinite(touchedMs)) return THIRTY_DAYS_SEC;
  const remaining = Math.floor((touchedMs + THIRTY_DAYS_SEC * 1000 - nowMs) / 1000);
  if (remaining <= 0) return 0;
  return Math.min(THIRTY_DAYS_SEC, remaining);
}

function writeFirstTouchRegistrationPromotionCookie(
  rawUtm: AmrUtmTuple,
  maxAgeSec: number,
  cookies: AmrCookieOps,
): void {
  if (maxAgeSec <= 0 || cookies.readCookie(REGISTRATION_PROMOTION_COOKIE)) return;
  const utm = sanitizeUtmTuple(rawUtm);
  if (!utm.utm_source && !utm.utm_campaign) return;
  const payload: Record<string, string> = {};
  if (utm.utm_source) payload.utmSource = utm.utm_source;
  if (utm.utm_medium) payload.utmMedium = utm.utm_medium;
  if (utm.utm_campaign) payload.utmCampaign = utm.utm_campaign;
  if (utm.utm_content) payload.utmContent = utm.utm_content;
  if (utm.utm_term) payload.utmTerm = utm.utm_term;
  cookies.writeCookie(REGISTRATION_PROMOTION_COOKIE, JSON.stringify(payload), maxAgeSec);
}

function writeFirstTouchCreatorAttrCookie(
  rawUtm: AmrUtmTuple,
  options: { maxAgeSec: number; touchedAtIso: string; landingPath?: string },
  cookies: AmrCookieOps,
): void {
  if (options.maxAgeSec <= 0 || cookies.readCookie(CREATOR_ATTR_COOKIE)) return;
  if (typeof window === 'undefined' || !window.location) return;
  const { protocol, hostname, port } = window.location;
  const normalizedHost = hostname.toLowerCase();
  if (protocol !== 'https:' || port || !CREATOR_MARKETING_HOSTS.has(normalizedHost)) return;

  const utm = sanitizeUtmTuple(rawUtm);
  const source = utm.utm_source ?? '';
  if (!CREATOR_SOURCE_PATTERN.test(source)) return;
  if (!source.startsWith('creator_') && utm.utm_medium !== 'creator') return;

  const rawPath = typeof options.landingPath === 'string' ? options.landingPath : '/';
  const pathname =
    rawPath.startsWith('/') && !rawPath.startsWith('//') && !rawPath.includes('\\')
      ? rawPath
      : '/';
  let link: URL;
  try {
    link = new URL(`https://${normalizedHost}/`);
    link.pathname = pathname;
  } catch {
    // fail-open: skip writing creator cookie if landing pathname cannot form a valid URL.
    return;
  }
  if (link.hostname.toLowerCase() !== normalizedHost) return;
  link.search = '';
  link.hash = '';
  const entries: Array<[string, string | undefined]> = [
    ['utm_source', source],
    ['utm_medium', utm.utm_medium],
    ['utm_campaign', utm.utm_campaign],
    ['utm_content', utm.utm_content],
    ['utm_term', utm.utm_term],
  ];
  for (const [key, value] of entries) {
    if (!value) continue;
    if (value.length > 150) return;
    link.searchParams.set(key, value);
  }
  if (link.href.length > MAX_CREATOR_LINK_LENGTH) return;

  cookies.writeCookie(
    CREATOR_ATTR_COOKIE,
    JSON.stringify({
      creatorSource: source,
      creatorLink: link.href,
      creatorTouchedAt: options.touchedAtIso,
    }),
    options.maxAgeSec,
  );
}

export function seedRootDomainAmrCookies(
  existingFirstTouch: AmrFirstTouchLike | undefined,
  freshUtm: AmrUtmTuple | undefined,
  now: Date,
  cookies: AmrCookieOps,
  freshLandingPath?: string,
): void {
  const nowMs = now.getTime();
  const isoNow = now.toISOString();
  if (existingFirstTouch && hasAnyUtm(existingFirstTouch)) {
    const remainingSec = computeRemainingTtlSec(existingFirstTouch.at, nowMs);
    const touchedAtIso =
      existingFirstTouch.at && Number.isFinite(Date.parse(existingFirstTouch.at))
        ? existingFirstTouch.at
        : isoNow;
    writeFirstTouchRegistrationPromotionCookie(existingFirstTouch, remainingSec, cookies);
    writeFirstTouchCreatorAttrCookie(
      existingFirstTouch,
      { maxAgeSec: remainingSec, touchedAtIso, landingPath: '/' },
      cookies,
    );
  }
  if (freshUtm && hasAnyUtm(freshUtm)) {
    writeFirstTouchRegistrationPromotionCookie(freshUtm, THIRTY_DAYS_SEC, cookies);
    writeFirstTouchCreatorAttrCookie(
      freshUtm,
      {
        maxAgeSec: THIRTY_DAYS_SEC,
        touchedAtIso: isoNow,
        landingPath: freshLandingPath ?? (typeof window !== 'undefined' ? window.location?.pathname || '/' : '/'),
      },
      cookies,
    );
  }
}

export function appendAmrAttributionHandoffParams(
  params: URLSearchParams,
  input: {
    firstTouch: AmrFirstTouchLike | undefined;
    lastTouch: AmrLastTouchLike | undefined;
    visitUtm: AmrVisitUtmLike | undefined;
    visitRef: string | undefined;
    cookies: AmrCookieOps;
  },
): void {
  const { firstTouch, lastTouch, visitUtm, visitRef, cookies } = input;
  const currentSearchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location?.search ?? '') : undefined;

  const urlRef = sanitizeV2EntityId(currentSearchParams?.get('ref')?.trim() || undefined);
  const urlRefShare = sanitizeV2EntityId(currentSearchParams?.get('od_ref_share')?.trim() || undefined);
  const urlRefWork = sanitizeV2EntityId(currentSearchParams?.get('od_ref_work')?.trim() || undefined);
  const urlUtm: AmrUtmTuple = currentSearchParams
    ? {
        utm_source: sanitizeV2ShortText(currentSearchParams.get('utm_source')?.trim() || undefined, 128),
        utm_medium: sanitizeV2ShortText(currentSearchParams.get('utm_medium')?.trim() || undefined, 128),
        utm_campaign: sanitizeV2ShortText(currentSearchParams.get('utm_campaign')?.trim() || undefined, 128),
        utm_content: sanitizeV2ShortText(currentSearchParams.get('utm_content')?.trim() || undefined, 128),
        utm_term: sanitizeV2ShortText(currentSearchParams.get('utm_term')?.trim() || undefined, 128),
      }
    : {};
  const visitUtmTuple: AmrUtmTuple = visitUtm
    ? {
        utm_source: visitUtm.utmSource,
        utm_medium: visitUtm.utmMedium,
        utm_campaign: visitUtm.utmCampaign,
        utm_content: visitUtm.utmContent,
        utm_term: visitUtm.utmTerm,
      }
    : {};

  const firstTouchUtm = sanitizeUtmTuple(firstTouch);
  const firstTouchRef = typeof firstTouch?.referral_code === 'string'
    ? sanitizeV2EntityId(firstTouch.referral_code)
    : undefined;
  const refShare = urlRefShare ?? lastTouch?.ref_share_id ?? firstTouch?.ref_share_id;
  const refWork = urlRefWork ?? lastTouch?.ref_work_id ?? firstTouch?.ref_work_id;

  // Keep UTM and referral code coherent from the same campaign tier
  // (current URL -> active visit -> firstTouch) so a returning visitor arriving
  // via a new creator/referral link never stitches an older first-touch UTM
  // onto the new ref.
  const hasUrlUtm = hasAnyUtm(urlUtm);
  const hasVisitUtm = hasAnyUtm(visitUtmTuple);
  const hasActiveCampaign = hasUrlUtm || Boolean(urlRef) || hasVisitUtm || Boolean(visitRef);
  const referralCode = hasActiveCampaign
    ? (urlRef ?? visitRef)
    : firstTouchRef;
  const effectiveUtm = hasActiveCampaign
    ? (hasUrlUtm ? urlUtm : hasVisitUtm ? visitUtmTuple : undefined)
    : (hasAnyUtm(firstTouchUtm) ? firstTouchUtm : undefined);

  if (refShare && !params.has('od_ref_share')) params.set('od_ref_share', refShare);
  if (refWork && !params.has('od_ref_work')) params.set('od_ref_work', refWork);
  if (referralCode && !params.has('ref')) params.set('ref', referralCode);
  if (effectiveUtm?.utm_source && !params.has('utm_source')) params.set('utm_source', effectiveUtm.utm_source);
  if (effectiveUtm?.utm_medium && !params.has('utm_medium')) params.set('utm_medium', effectiveUtm.utm_medium);
  if (effectiveUtm?.utm_campaign && !params.has('utm_campaign')) params.set('utm_campaign', effectiveUtm.utm_campaign);
  if (effectiveUtm?.utm_content && !params.has('utm_content')) params.set('utm_content', effectiveUtm.utm_content);
  if (effectiveUtm?.utm_term && !params.has('utm_term')) params.set('utm_term', effectiveUtm.utm_term);

  seedRootDomainAmrCookies(
    firstTouch,
    hasAnyUtm(urlUtm) ? urlUtm : hasAnyUtm(visitUtmTuple) ? visitUtmTuple : undefined,
    new Date(),
    cookies,
    hasAnyUtm(urlUtm) && typeof window !== 'undefined' ? window.location?.pathname || '/' : '/',
  );
}
