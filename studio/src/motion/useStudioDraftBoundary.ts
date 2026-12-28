import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AssetDraft } from './AssetComposer';
import { getPrivateAccountLeaveEpoch, getPrivateSwrIdentity, isVerifyingPrivateOwner, subscribePrivateStorageInvalidation, subscribePrivateSwrIdentity } from './swrCache';
import { useVisibilityPolling } from '../hooks/useVisibilityPolling';
import { clearGuestStudioAutoSubmit, retireUnclaimedStudioIntent } from './authRecoveryStore';
import { subscribeStudioDraftReset } from './studioDraftSession';

// Keep retries outside the hidden route. The session notice starts the initial coalesced read.
export function useOwnerVerification(refresh: (billing: boolean, coalesce: boolean) => Promise<unknown>) {
  const checking = useSyncExternalStore(subscribePrivateSwrIdentity, isVerifyingPrivateOwner, () => false);
  useVisibilityPolling(async () => {
    if (!isVerifyingPrivateOwner() || navigator.onLine === false) return;
    await refresh(false, true);
    // The summary hook reports transient failures as an empty result. Back off until verified.
    if (isVerifyingPrivateOwner()) throw new Error('Account verification pending');
  }, { enabled: checking, immediate: false, intervalMs: 2000 });
  useEffect(() => {
    if (!checking) return;
    const reconnect = () => { if (isVerifyingPrivateOwner()) void refresh(false, true); };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [checking, refresh]);
  return checking;
}

/** A guest navigation into login must keep the one-shot intent until the account is known. */
function leaveSignedInPage() {
  if (getPrivateSwrIdentity()) clearGuestStudioAutoSubmit();
}

export function useStudioDraftBoundary(pathname = window.location.pathname) {
  const ownerEpoch = useSyncExternalStore(subscribePrivateStorageInvalidation, getPrivateAccountLeaveEpoch, () => 0);
  const previousPath = useRef(pathname);
  useLayoutEffect(() => {
    if (previousPath.current !== pathname) leaveSignedInPage();
    previousPath.current = pathname;
  }, [pathname]);
  useEffect(() => {
    window.addEventListener('pagehide', leaveSignedInPage);
    return () => window.removeEventListener('pagehide', leaveSignedInPage);
  }, []);
  const studioDrafts = useRef(new Map<string, AssetDraft>());
  const [studioVisit, setStudioVisit] = useState(0);
  // Opening a seeded Studio scene changes studioVisit but must preserve the library draft.
  const [assetLibraryEpoch, setAssetLibraryEpoch] = useState(0);
  useEffect(() => subscribeStudioDraftReset(() => {
    studioDrafts.current.clear();
    setAssetLibraryEpoch(epoch => epoch + 1);
    setStudioVisit(visit => visit + 1);
  }, retireUnclaimedStudioIntent), []);
  return { studioDrafts, studioVisit, setStudioVisit, assetLibraryEpoch, ownerEpoch };
}
