import {
  CARRY_GUEST_SEND_DRAFT_KEY as GUEST_SEND_DRAFT_KEY, CARRY_PRIVATE_SCOPE_KEY, PENDING_DRAFT_TTL_MS, STUDIO_LOGOUT_REVISION,
} from '../../../shared/draft-carry';
import { readStorage, storageLifetime, writeStorage } from '../gameHostBoundary/storage';
import { currentReturnToPath, matchesAuthReturnPath } from '../motion/authRecoveryStore';
import type { GuestSendDraft } from '../super-agent/guestSendDraft';
import { subscribePrivateStorageInvalidation } from '../motion/swrCache';

export type GuestDraftReturn = Partial<GuestSendDraft> & {
  text: string;
  returnTo: string;
  savedAt: number;
  logoutRevision?: string | null;
  sourceScope?: string;
};

let pendingReturn: GuestDraftReturn | null = null;

export function guestLogoutRevision() {
  // The mounted Game host already binds its pending intent to the session owner.
  try { return storageLifetime() ? null : readStorage('local', STUDIO_LOGOUT_REVISION); }
  catch {
    // fail-open: blocked local storage must not prevent sign-in.
    return null;
  }
}

// Call immediately before redirecting. The cancellation callback only removes this exact backup.
export function saveGuestSendDraft(draft: Partial<GuestSendDraft> & { text: string }, options?: { onlyIfEmpty: boolean }) {
  const serialized = JSON.stringify({
    ...draft,
    ...(draft.modeOptions?.codingWorkdir ? { modeOptions: { ...draft.modeOptions, codingWorkdir: '' } } : {}),
    savedAt: Date.now(), returnTo: currentReturnToPath(), logoutRevision: guestLogoutRevision(),
  });
  try {
    if (options?.onlyIfEmpty && readStorage('session', GUEST_SEND_DRAFT_KEY) !== null) return;
    writeStorage('session', GUEST_SEND_DRAFT_KEY, serialized);
  } catch {
    // fail-open: a blocked store must not prevent sign-in.
    return;
  }
  return () => {
    try {
      if (readStorage('session', GUEST_SEND_DRAFT_KEY) === serialized) writeStorage('session', GUEST_SEND_DRAFT_KEY, null);
    } catch {
      // fail-open: storage may have become unavailable while the modal was open.
    }
  };
}

function matchesGuestRoute(returnTo: string): boolean {
  if (matchesAuthReturnPath(returnTo)) return true;
  // Public routing can append a single trailing slash when removing the carry fragment.
  const path = returnTo.split(/[?#]/, 1)[0];
  if (path.length < 2 || path.startsWith('//')) return false;
  const alternate = path.endsWith('/') ? path.slice(0, -1) : path + '/';
  return matchesAuthReturnPath(alternate + returnTo.slice(path.length));
}

function validReturn(draft: GuestDraftReturn | null): draft is GuestDraftReturn {
  if (!draft || typeof draft.text !== 'string' || !Number.isFinite(draft.savedAt)) return false;
  const age = Date.now() - draft.savedAt;
  return age >= 0 && age < PENDING_DRAFT_TTL_MS && typeof draft.returnTo === 'string'
    && draft.returnTo.startsWith('/') && !draft.returnTo.startsWith('//')
    && (draft.logoutRevision ?? null) === guestLogoutRevision();
}

// Claim once before lazy routes mount. An unrelated composer cannot consume another page's draft.
export function claimGuestSendDraft(signingIn = false) {
  try {
    const raw = readStorage('session', GUEST_SEND_DRAFT_KEY);
    if (raw !== null) pendingReturn = null;
    const draft = raw === null ? pendingReturn : JSON.parse(raw) as GuestDraftReturn;
    if (!validReturn(draft)) {
      if (raw !== null) writeStorage('session', GUEST_SEND_DRAFT_KEY, null);
      pendingReturn = null;
      return;
    }
    if (!matchesGuestRoute(draft.returnTo)) {
      // Keep a different page's backup across reloads. A login elsewhere cannot establish
      // ownership of an anonymous draft from an interrupted sign-in.
      if (signingIn && !draft.sourceScope) discardGuestSendDraft();
      return;
    }
    if (raw !== null) writeStorage('session', GUEST_SEND_DRAFT_KEY, null);
    pendingReturn = draft;
  } catch {
    // fail-open: ignore an unreadable backup without interrupting account setup.
    discardGuestSendDraft();
  }
}

export function takeGuestSendDraft(liveScope?: string | null): GuestDraftReturn | null {
  claimGuestSendDraft();
  const draft = pendingReturn;
  if (!draft) return null;
  if (draft.sourceScope !== undefined) {
    try {
      const current = readStorage('local', CARRY_PRIVATE_SCOPE_KEY);
      // A cold shell may still be fetching the account. A mismatched owner is never pending.
      if (liveScope === null && (!current || current === draft.sourceScope)) return null;
      if (!current || current !== draft.sourceScope || (liveScope !== undefined && liveScope !== current)) {
        pendingReturn = null;
        return null;
      }
    } catch {
      // fail-open: the editor remains empty if the destination account cannot be verified.
      pendingReturn = null;
      return null;
    }
  }
  if (!matchesGuestRoute(draft.returnTo)) return null;
  pendingReturn = null;
  return draft;
}

export function discardGuestSendDraft() {
  pendingReturn = null;
  try { writeStorage('session', GUEST_SEND_DRAFT_KEY, null); } catch {
    // fail-open: a blocked session store must not interrupt account teardown.
  }
}

subscribePrivateStorageInvalidation(leavingAccount => {
  if (leavingAccount) discardGuestSendDraft();
  else claimGuestSendDraft(true);
});
