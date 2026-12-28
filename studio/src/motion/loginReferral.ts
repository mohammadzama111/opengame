import { sanitizeV2EntityId, sanitizeV2ShortText } from '../../../tracking/v2/contract.ts';
import { readStorage, writeStorage } from '../gameHostBoundary/storage';
import type { V2FirstTouch } from './trackingV2';

const storageKey = 'od_v2_visit_referral';
const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

// Keep the invitation and its campaign together. Never fill a missing field from a different acquisition.
function invitation(params: URLSearchParams) {
  const ref = sanitizeV2EntityId(params.get('ref'));
  if (!ref) return;
  const clean = new URLSearchParams({ ref });
  for (const key of utmKeys) {
    const value = sanitizeV2ShortText(params.get(key));
    if (value) clean.set(key, value);
  }
  return clean;
}

export function captureLoginReferral(params: URLSearchParams, visitId: string) {
  const referral = invitation(params);
  if (!referral) return;
  try {
    writeStorage('session', storageKey, JSON.stringify({ visitId, search: referral.toString() }));
  } catch {
    // The current URL still works when session storage is unavailable.
  }
}

function visitReferral(getVisitId: () => string) {
  try {
    const record = JSON.parse(readStorage('session', storageKey) ?? 'null');
    if (!record || typeof record.search !== 'string') return;
    if (record.visitId === getVisitId()) return invitation(new URLSearchParams(record.search));
    writeStorage('session', storageKey, null);
  } catch {
    // Ignore malformed or inaccessible session data.
  }
}

export function appendLoginReferral(params: URLSearchParams, first: V2FirstTouch | undefined, getVisitId: () => string) {
  const current = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const referral = invitation(current) ?? visitReferral(getVisitId);
  // An explicit invitation from the caller must not inherit another referral's campaign.
  const ref = referral ? referral.get('ref') : first?.referral_code;
  if (params.has('ref') && params.get('ref') !== ref) return;
  if (ref && !params.has('ref')) params.set('ref', ref);
  for (const key of utmKeys) {
    const value = referral ? referral.get(key) : first?.[key];
    if (value && !params.has(key)) params.set(key, value);
  }
}
