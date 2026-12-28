import { readStorage } from '../gameHostBoundary/storage';
import { isDesktopApp } from './platformHost';
import { hostedPopupApi } from './hostedPopup';
import type { CloudAccountSummary } from '../motion/cloudAccountTypes';
import { STUDIO_LOGOUT_REVISION } from '../../../shared/draft-carry';
import { getPrivateStorageEpoch, getPrivateSwrIdentity, isCurrentPrivateStorageEpoch } from '../motion/swrCache';

type DraftOwner = { user: string; workspace: string; revision: string | null };
export type SendOwner = DraftOwner & { epoch: number };

function logoutRevision() {
  return readStorage('local', STUDIO_LOGOUT_REVISION);
}

export function usesHostedLogin() {
  return Boolean(hostedPopupApi) && !isDesktopApp();
}

export function canSendStudioDraft(account: CloudAccountSummary | null) {
  if (!usesHostedLogin()) return true;
  const owner = account && confirmedOwner(account);
  return Boolean(owner && ownsSend(owner));
}

// Read synchronously after guestAction has consumed and verified the permission.
export function claimedOwner(): SendOwner | null {
  const parts = getPrivateSwrIdentity()?.split(':');
  if (!parts || parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    return { user: parts[0], workspace: parts[1], revision: logoutRevision(), epoch: getPrivateStorageEpoch() };
  } catch {
    // fail-open: An unreadable revision cannot authorize a request.
    return null;
  }
}

export function confirmedOwner(account: CloudAccountSummary): SendOwner | null {
  const user = account.userId;
  const workspace = account.activeWorkspace?.id;
  if (account.state !== 'signed-in' || !user || !workspace) return null;
  try {
    return { user, workspace, revision: logoutRevision(), epoch: getPrivateStorageEpoch() };
  } catch {
    // fail-open: Without a readable logout revision there is no verified owner to resume.
    return null;
  }
}

function ownsDraft(owner: DraftOwner) {
  try {
    return Boolean(owner.user && owner.workspace && owner.revision === logoutRevision() &&
      getPrivateSwrIdentity() === owner.user + ':' + owner.workspace);
  } catch {
    // fail-open: Unavailable storage cannot prove ownership. Leave the draft untouched.
    return false;
  }
}

export function ownsSend(owner: SendOwner) {
  return Boolean(hostedPopupApi && ownsDraft(owner) && isCurrentPrivateStorageEpoch(owner.epoch));
}

// Assertions only. The authenticated server session selects the workspace.
export function draftOwnerHeaders(owner?: SendOwner): Record<string, string> {
  if (!owner) return {};
  if (!ownsSend(owner)) throw Object.assign(new Error('The active workspace changed.'), { code: 'DRAFT_OWNER_MISMATCH' });
  return {
    'x-studio-draft-state': 'owned',
    'x-studio-draft-user-id': owner.user,
    'x-studio-draft-workspace-id': owner.workspace,
  };
}
