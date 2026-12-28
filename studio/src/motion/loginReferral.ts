import { sanitizeV2EntityId, sanitizeV2ShortText } from '../../../tracking/v2/contract.ts';
import type { V2FirstTouch } from './trackingV2';

const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
export type LoginReferral = Pick<V2FirstTouch, typeof utmKeys[number]> & { referral_code: string };

// The invitation owns its campaign even if a later landing changes the page-view UTM fields.
export function readLoginReferral(source: unknown): LoginReferral | undefined {
  if (!source || typeof source !== 'object') return;
  const field = (key: keyof LoginReferral) => {
    const value = source instanceof URLSearchParams
      ? source.get(key === 'referral_code' ? 'ref' : key)
      : (source as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : undefined;
  };
  const ref = sanitizeV2EntityId(field('referral_code'));
  if (!ref) return;
  const clean: LoginReferral = { referral_code: ref };
  for (const key of utmKeys) {
    const value = sanitizeV2ShortText(field(key));
    if (value) clean[key] = value;
  }
  return clean;
}

export function appendLoginReferral(
  params: URLSearchParams,
  first: V2FirstTouch | undefined,
  visitReferral: () => LoginReferral | undefined,
) {
  const current = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : undefined;
  const source = readLoginReferral(current) ?? visitReferral() ?? first;
  // An explicit invitation from the caller must not inherit another referral's campaign.
  if (params.has('ref') && params.get('ref') !== source?.referral_code) return;
  if (source?.referral_code && !params.has('ref')) params.set('ref', source.referral_code);
  for (const key of utmKeys) {
    const value = source?.[key];
    if (value && !params.has(key)) params.set(key, value);
  }
}
