import { useMemo } from 'react';
import { beginGuestAction, claimGuestAction, revokeGuestAction } from '../motion/guestAction';
import { studioSessionStorage } from '../motion/studioDraftSession';
import { useAccountSummary } from '../motion/AccountSettings';
import type { CloudAccountSummary } from '../motion/cloudAccountTypes';
import { useGuestAction } from '../motion/useStudioDraftBoundary';

export function canAccessGuestDraft() {
  return studioSessionStorage() !== null;
}

const actions = { begin: beginGuestAction, claim: claimGuestAction, revoke: revokeGuestAction };

export function useGuestSendPermission(): (typeof actions & { approved: string | null; account: CloudAccountSummary | null }) | null {
  const approved = useGuestAction();
  // Observe the summary verified by the login flow without starting a second account request.
  const { account } = useAccountSummary({ enabled: false });
  return useMemo(() => ({ ...actions, approved, account }), [approved, account]);
}
