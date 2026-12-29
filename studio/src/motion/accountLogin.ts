import { isEntitlementHookId } from '../../../shared/entitlement-hooks';
import type { AccountSummary } from '../../../shared/provider-directory';
import { resolvePendingCloudDisklessMode } from '../utils/cloudRuntime';
import { isDesktopApp, startDesktopBrowserLogin } from '../utils/platformHost';
import { clearGuestStudioAutoSubmit, currentReturnToPath } from './authRecoveryStore';
import type { EntryAttribution } from './entitlementAttribution';
import { newTrackingId, send, type Fields } from './reporting';
import { gatewayRequest } from './gatewayClient';
import { isOdSilentSignInOptedOut } from './odSilentSignIn';
import { isBrowserTrackingSuppressed } from './tracking';
import { appendV2AuthHandoffParams } from './trackingV2';
import { hostedPopupApi } from '../utils/hostedPopup';
import { hasEntitlementModalListeners, openEntitlementModal } from './entitlementModalBus';
import { guestLoginFragment } from './guestAction';
import { publicUrl } from '../utils/publicBase';
import { mergedHostReturnTo } from '../utils/draftCarry';
import { copyAgentCampaign, isAgentLanding } from './agentAttribution';

export function buildLoginUrl(
  returnTo = currentReturnToPath(),
  attribution?: {
    hookId?: string;
    entryId?: string;
    deviceId?: string;
    studio?: string;
    studioId?: string;
    workType?: string;
    popup?: boolean;
    popupAttemptId?: string;
  },
): string {
  const agent = isAgentLanding();
  if (agent) {
    const target = new URL(mergedHostReturnTo(returnTo, null), window.location.origin);
    copyAgentCampaign(target.searchParams, target.searchParams);
    returnTo = mergedHostReturnTo(target.pathname + target.search + target.hash, null);
  }
  const params = new URLSearchParams({ returnTo: returnTo || '/' });
  // Hosted sign-out deliberately preserves the OpenDesign session. Require fresh
  // authentication on the next explicit sign-in instead of silently adopting it.
  if (isOdSilentSignInOptedOut() && !isDesktopApp()) params.set('prompt', 'login');
  if (attribution?.popup) {
    params.set('popup', '1');
    if (attribution.popupAttemptId) params.set('popup_id', attribution.popupAttemptId);
  }
  const suppressed = isBrowserTrackingSuppressed();
  appendV2AuthHandoffParams(params, {
    hookId: attribution?.hookId,
    entryId: attribution?.entryId,
    deviceId: attribution?.deviceId,
    suppressDeviceId: suppressed,
    studio: attribution?.studio ?? attribution?.studioId,
    workType: attribution?.workType,
  });
  if (agent && params.get('tracking') !== 'off') {
    // Validate the original invitation before a handoff can collapse duplicate query fields.
    const current = new URLSearchParams(window.location.search);
    copyAgentCampaign(params, current.has('ref') ? current : params);
  }
  // Under the merged-site prefix the sign-in route lives below the auth prefix; returnTo stays an internal path.
  const url = publicUrl(`/auth/login?${params.toString()}`);
  if (attribution?.popup) return url;
  const manual = ['header_signin', 'other_hook', 'explore_grant_float_card'].includes(attribution?.hookId ?? '') && !isDesktopApp();
  const receipt = params.get('tracking') === 'off' || ['other_hook', 'onboarding_signin'].includes(params.get('hook_id') ?? '');
  return url + guestLoginFragment(attribution?.entryId, manual ? (receipt ? 'receipt' : 'redirect') : undefined);
}

export async function startAccountLogin(
  attribution: EntryAttribution & { workType?: string; onAuthCancel?: () => void; onAuthSuccess?: () => void },
  // A composer that reports a modal open leaves the next provider click to the dialog.
  onStart?: (opensModal: boolean) => void,
): Promise<AccountSummary | undefined> {
  if (attribution.hookId !== 'studio_generate') clearGuestStudioAutoSubmit();
  const returnTo = currentReturnToPath();
  const cloud = await resolvePendingCloudDisklessMode();
  const opensModal = Boolean(cloud && !isDesktopApp() && hostedPopupApi && hasEntitlementModalListeners());
  onStart?.(opensModal);
  if (!cloud) {
    return gatewayRequest<AccountSummary>('settings/account/login', 'POST', attribution);
  }
  if (isDesktopApp()) {
    const loginUrl = buildLoginUrl(returnTo, attribution);
    const result = await startDesktopBrowserLogin({ loginUrl, returnTo });
    if (!result.ok) throw new Error(result.error || 'Could not start sign-in');
    return;
  }
  if (opensModal) {
    openEntitlementModal({
      mode: 'guest', hookId: isEntitlementHookId(attribution.hookId) ? attribution.hookId : 'other_hook',
      entryId: attribution.entryId, returnTo,
      attribution: { studioId: attribution.studioId, workType: attribution.workType },
      ...(attribution.onAuthSuccess ? { onAuthSuccess: attribution.onAuthSuccess } : {}),
      ...(attribution.onAuthCancel ? { onAuthCancel: attribution.onAuthCancel } : {}),
    }, { signInClickReported: !onStart });
    return;
  }
  window.location.assign(publicUrl(buildLoginUrl(returnTo, attribution)));
}

/** Create is the default workspace. Keep the offer off existing chats and editor modes. */
export function isSignupGrantLanding({ pathname, search }: Pick<Location, 'pathname' | 'search'>) {
  const path = pathname.replace(/\/$/, '');
  return path === '/explore' || (path === '/agent' && !new URLSearchParams(search).has('mode'));
}

export function startSignupGrantLogin(
  hookId: 'header_signin' | 'studio_generate' | 'explore_grant_float_card',
  page: Fields<'ui_click'>['page_name'],
  entryId: string = newTrackingId(),
) {
  send('ui_click', {
    page_name: page,
    area: hookId === 'header_signin' ? 'header' : 'entitlement_gate',
    element: 'start_sign_in',
    hook_id: hookId,
    entry_id: entryId,
  });
  return startAccountLogin({ hookId, entryId });
}
