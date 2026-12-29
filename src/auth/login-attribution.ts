import { sanitizeV2EntityId, sanitizeV2ShortText } from '../../tracking/v2/contract.ts';

const LOGIN_REF_KEYS = ['od_ref_share', 'od_ref_work', 'ref'] as const;
const LOGIN_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export function applyLoginAttributionHandoff(
  target: Record<string, string>,
  readQuery: (key: string) => string | undefined,
  returnTo: string,
): void {
  let returnToParams: URLSearchParams;
  try {
    returnToParams = new URL(returnTo, 'https://example.invalid').searchParams;
  } catch {
    // fail-open: ignore malformed returnTo when extracting optional attribution query params.
    returnToParams = new URLSearchParams();
  }
  for (const key of LOGIN_REF_KEYS) {
    const val = sanitizeV2EntityId(readQuery(key) ?? returnToParams.get(key) ?? undefined);
    if (val) target[key] = val;
  }
  const topLevelUtm: Record<string, string> = {};
  for (const key of LOGIN_UTM_KEYS) {
    const val = sanitizeV2ShortText(readQuery(key), 256);
    if (val) topLevelUtm[key] = val;
  }
  if (Object.keys(topLevelUtm).length > 0) {
    Object.assign(target, topLevelUtm);
    return;
  }
  for (const key of LOGIN_UTM_KEYS) {
    const val = sanitizeV2ShortText(returnToParams.get(key) ?? undefined, 256);
    if (val) target[key] = val;
  }
}
