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

// Arm only the next full-page login. A popup, URL construction or ordinary departure never arms it.
let redirect: { entryId?: string; path: string; controller: AbortController } | undefined;

export function armGuestLoginRedirect(entryId?: string, signal?: AbortSignal) {
  redirect?.controller.abort();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  redirect = { entryId, path: currentReturnToPath(), controller };
  const options = { signal: controller.signal, once: true };
  for (const event of ['pageshow', 'popstate', 'pointerdown', 'keydown']) window.addEventListener(event, cancel, options);
  signal?.addEventListener('abort', cancel, options);
  const timer = window.setTimeout(cancel, 30_000);
  controller.signal.addEventListener('abort', () => {
    window.clearTimeout(timer);
    redirect = undefined;
  }, { once: true });
  return cancel;
}

export function takeGuestLoginRedirect() {
  const intent = redirect;
  intent?.controller.abort();
  return intent && intent.path === currentReturnToPath() ? intent : undefined;
}

export function guestLogoutRevision() {
  // The mounted Game host already binds its pending intent to the session owner.
  try { return storageLifetime() ? null : readStorage('local', STUDIO_LOGOUT_REVISION); }
  catch {
    // fail-open: blocked local storage must not prevent sign-in.
    return null;
  }
}

// Call immediately before redirecting. The cancellation callback only removes this exact backup.
export function saveGuestSendDraft(draft: Partial<GuestSendDraft> & { text: string }) {
  const serialized = JSON.stringify({
    ...draft,
    ...(draft.modeOptions?.codingWorkdir ? { modeOptions: { ...draft.modeOptions, codingWorkdir: '' } } : {}),
    savedAt: Date.now(), returnTo: currentReturnToPath(), logoutRevision: guestLogoutRevision(),
  });
  try {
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
  if (path.length < 2) return false;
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

// Keep the session entry intact through boot, lazy route loading and account hydration.
// Only the active composer takes it. A newer live edit also retires the obsolete backup.
export function takeGuestSendDraft(liveScope?: string | null): GuestDraftReturn | null {
  try {
    const raw = readStorage('session', GUEST_SEND_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as GuestDraftReturn;
    if (!validReturn(draft)) return discardGuestSendDraft();
    if (draft.sourceScope !== undefined) {
      const current = readStorage('local', CARRY_PRIVATE_SCOPE_KEY);
      if (current && current !== draft.sourceScope) return discardGuestSendDraft();
      if (liveScope === null) return null;
      if (current !== draft.sourceScope || (liveScope !== undefined && liveScope !== current)) return discardGuestSendDraft();
    }
    if (!matchesGuestRoute(draft.returnTo)) return null;
    writeStorage('session', GUEST_SEND_DRAFT_KEY, null);
    return draft;
  } catch {
    // fail-open: a broken store cannot block sign-in or expose an unverified draft.
    return discardGuestSendDraft();
  }
}

export function discardGuestSendDraft() {
  try { writeStorage('session', GUEST_SEND_DRAFT_KEY, null); } catch {
    // fail-open: a blocked session store must not interrupt account teardown.
  }
  return null;
}

subscribePrivateStorageInvalidation(leavingAccount => {
  if (leavingAccount) {
    redirect?.controller.abort();
    discardGuestSendDraft();
  }
});
