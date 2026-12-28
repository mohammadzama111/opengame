import {
  CARRY_GUEST_SEND_DRAFT_KEY,
  CARRY_PENDING_DRAFT_KEY,
  CARRY_STUDIO_DRAFTS_KEY,
  STUDIO_DRAFT_OWNER_KEY as ownerKey,
} from '../../../shared/draft-carry';
import { safeLocalStorage, safeSessionStorage } from '../utils/safeStorage';
import { PRIVATE_SCOPE_STORAGE_KEY, STUDIO_LOGOUT_REVISION } from './privateAccountStorage';
import { getPrivateAccountLeaveEpoch, getPrivateStorageEpoch, getPrivateSwrIdentity, subscribePrivateStorageInvalidation } from './swrCache';

export const STUDIO_DRAFTS_STORAGE_KEY = CARRY_STUDIO_DRAFTS_KEY;
export const GUEST_STUDIO_AUTOSUBMIT_KEY = 'om:guest-studio-autosubmit';
const listeners = new Set<() => void>();

export function subscribeStudioDraftReset(listener: () => void, onDeparture: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // Login may have completed since this workspace mounted.
    const owner = getPrivateSwrIdentity();
    if (!owner || listeners.size) return;
    // A synchronous replacement (including Strict Mode) is still the same workspace.
    queueMicrotask(() => {
      if (!listeners.size && getPrivateSwrIdentity() === owner) onDeparture();
    });
  };
}

function removeStoredValue(storage: Storage, key: string) {
  try {
    storage.removeItem(key);
  } catch {
    // A failed removal must not leave readable content under the next owner.
    storage.setItem(key, '');
  }
}

export function revokeStudioIntent(storage: Storage) {
  removeStoredValue(storage, GUEST_STUDIO_AUTOSUBMIT_KEY);
}

// A different tab may have populated the cold account cache while this tab was at the identity provider.
export function holdGuestSendDraft(key: string, revision: string | null) {
  const previous = getPrivateSwrIdentity();
  const storage = safeSessionStorage();
  if (!previous || !storage || storage.getItem(ownerKey) !== JSON.stringify([null, null, revision])) return;
  const raw = storage.getItem(CARRY_GUEST_SEND_DRAFT_KEY);
  if (!raw) return;
  const draft = JSON.parse(raw);
  if (draft?.idempotencyKey !== key || typeof draft.text !== 'string') return;
  const epoch = getPrivateStorageEpoch();
  const leaves = getPrivateAccountLeaveEpoch();
  removeStoredValue(storage, CARRY_GUEST_SEND_DRAFT_KEY);
  const restore = (verified: string, approve: boolean) => {
    if (leaves !== getPrivateAccountLeaveEpoch()) return;
    const expectedEpoch = previous === verified ? epoch : epoch + 1;
    if (getPrivateStorageEpoch() !== expectedEpoch) return;
    if (previous === verified && safeLocalStorage()?.getItem(STUDIO_LOGOUT_REVISION) !== revision) return;
    const target = studioSessionStorage();
    if (!target || target.getItem(CARRY_GUEST_SEND_DRAFT_KEY)) return;
    const manual = { text: draft.text, returnTo: draft.returnTo };
    target.setItem(CARRY_GUEST_SEND_DRAFT_KEY, approve ? raw : JSON.stringify(manual));
  };
  return { previous, restore };
}

function discardSession(storage: Storage) {
  revokeStudioIntent(storage);
  removeStoredValue(storage, STUDIO_DRAFTS_STORAGE_KEY);
  removeStoredValue(storage, ownerKey);
}

/** Also check ownership on cold loads, when the previous document missed storage events. */
export function studioSessionStorage(): Storage | null {
  const storage = safeSessionStorage();
  if (!storage) return null;
  const shared = safeLocalStorage();
  const scope = getPrivateSwrIdentity();
  const sharedScope = shared?.getItem(PRIVATE_SCOPE_STORAGE_KEY);
  if (sharedScope && sharedScope !== scope) return null;
  bindStudioStorage(storage, shared, scope);
  return storage;
}

/** Only an explicitly marked guest session may pass through first sign-in. */
export function bindStudioStorage(storage: Storage, shared: Storage | null, scope: string | null) {
  const revision = shared?.getItem(STUDIO_LOGOUT_REVISION);
  const guest = JSON.stringify([null, null, revision]);
  const binding = JSON.stringify([scope, shared?.getItem(PRIVATE_SCOPE_STORAGE_KEY), revision]);
  const owner = storage.getItem(ownerKey);
  if (owner === binding) return;
  if (owner !== guest) {
    discardSession(storage);
    if (owner) {
      removeStoredValue(storage, CARRY_GUEST_SEND_DRAFT_KEY);
      removeStoredValue(storage, CARRY_PENDING_DRAFT_KEY);
    }
  }
  storage.setItem(ownerKey, binding);
}

export function retireStudioDrafts() {
  try {
    const storage = safeSessionStorage();
    if (storage) {
      discardSession(storage);
      removeStoredValue(storage, CARRY_GUEST_SEND_DRAFT_KEY);
      removeStoredValue(storage, CARRY_PENDING_DRAFT_KEY);
    }
  } finally {
    for (const listener of listeners) listener();
  }
}

// Session storage outlives the workspace and must be retired even with no React subscribers.
subscribePrivateStorageInvalidation(leavingAccount => {
  if (leavingAccount) retireStudioDrafts();
  else studioSessionStorage(); // Adopt a guest's draft on first sign-in.
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== PRIVATE_SCOPE_STORAGE_KEY) return;
    if (event.storageArea && event.storageArea !== safeLocalStorage()) return;
    // Even if the final scope is unchanged, consent cannot span a queued logout or A → B → A.
    const scope = getPrivateSwrIdentity();
    if (scope && event.newValue !== scope && (!event.oldValue || event.oldValue === scope)) retireStudioDrafts();
  });
}
