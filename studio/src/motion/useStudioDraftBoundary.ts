import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SkillParameters } from './skillCatalog';
import type { AssetDraft } from './AssetComposer';
import { getPrivateAccountLeaveEpoch, getPrivateSwrIdentity, isVerifyingPrivateOwner, subscribePrivateStorageInvalidation, subscribePrivateSwrIdentity } from './swrCache';
import { useVisibilityPolling } from '../hooks/useVisibilityPolling';
import { clearGuestStudioAutoSubmit, retireUnclaimedStudioIntent } from './authRecoveryStore';
import { guestActionStore, revokeGuestAction } from './guestAction';
import { subscribeStudioDraftReset } from './studioDraftSession';

// Keep retries outside the hidden route. The session notice starts the initial coalesced read.
export function useOwnerVerification(refresh: (billing: boolean, coalesce: boolean) => Promise<unknown>) {
  const checking = useSyncExternalStore(subscribePrivateSwrIdentity, isVerifyingPrivateOwner, () => false);
  useVisibilityPolling(async () => {
    if (!isVerifyingPrivateOwner()) return;
    if (navigator.onLine === false) throw new Error('Offline');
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

export function useGuestAction() {
  return useSyncExternalStore(guestActionStore.subscribe, guestActionStore.approved, () => null);
}

export function useGuestLoginReturn() {
  const waiting = useSyncExternalStore(guestActionStore.subscribe, guestActionStore.waiting, () => false);
  useEffect(() => {
    if (!waiting) return;
    const timeout = window.setTimeout(revokeGuestAction, 10_000);
    return () => window.clearTimeout(timeout);
  }, [waiting]);
  return waiting;
}

/** A guest navigation into login must keep the one-shot intent until the account is known. */
function leaveSignedInPage() {
  if (getPrivateSwrIdentity()) clearGuestStudioAutoSubmit();
}

export function useStudioDraftBoundary(pathname = window.location.pathname) {
  const ownerEpoch = useSyncExternalStore(subscribePrivateStorageInvalidation, getPrivateAccountLeaveEpoch, () => 0);
  // Replace the map on departure so callbacks on retired pages can never write into the new one.
  const ownerDrafts = useMemo(() => ({
    ownerEpoch,
    skillBriefs: { current: new Map<string, SkillParameters>() },
  }), [ownerEpoch]);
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
  return { ...ownerDrafts, studioDrafts, studioVisit, setStudioVisit, assetLibraryEpoch };
}
