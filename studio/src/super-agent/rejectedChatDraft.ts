import { currentReturnToPath } from '../motion/authRecoveryStore';
import { captureChatSubmission } from '../motion/chatOwner';
import type { CloudSummaryApiResponse } from '../motion/cloudAccountTypes';
import { gatewayRequest } from '../motion/gatewayClient';
import { getPrivateStorageEpoch, getPrivateSwrIdentity, isCurrentPrivateStorageEpoch, stayedWithSameUserSince } from '../motion/swrCache';
import type { ChatOwner, ChatSubmission } from '../../../shared/chat-submission';
import type { SuperAgentPromptSegment, SuperAgentQueuedMessage } from '../../../shared/super-agent';
import type { SuperAgentDraftSeed } from './optimisticHandoff';

type Draft = Omit<SuperAgentDraftSeed, 'id'> & {
  queueId?: string;
  segments?: SuperAgentPromptSegment[];
  workingDir?: string;
};
type Held = { draft: Draft; revision: number; expires: number; verifiedEpoch?: number };

// Never serialize rejected text, instructions or attachment references into another account's storage.
const held = new WeakMap<NonNullable<ChatSubmission['session']>, Map<string, Held>>();
const listeners = new Set<() => void>();

export function subscribeRejectedDraftReady(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function draftRoute(chatId?: string | null, studio?: string | null) {
  return JSON.stringify([currentReturnToPath(), chatId, studio]);
}

function key(owner: ChatOwner, route: string) {
  return JSON.stringify([owner.user, owner.workspace, route]);
}

function currentDraftScope(route: string) {
  const epoch = getPrivateStorageEpoch();
  const submission = captureChatSubmission(true);
  const owner = submission?.binding.owner;
  const session = submission?.session;
  if (!owner || !session || getPrivateSwrIdentity() !== `${owner.user}:${owner.workspace ?? ''}`
    || !isCurrentPrivateStorageEpoch(epoch)) return;
  return { epoch, submission, session, id: key(owner, route) };
}

export function accountMismatch(error: unknown) {
  const conflict = error as { status?: number; code?: string };
  return conflict?.status === 409 && conflict.code === 'DRAFT_OWNER_MISMATCH';
}

export function canRestoreWorkspaceHandoff(route: string, error: unknown, submission: ChatSubmission | undefined, ownerEpoch: number) {
  const conflict = error as { status?: number; code?: string; current?: ChatOwner };
  if (conflict?.status !== 409 || conflict.code !== 'DRAFT_WORKSPACE_MISMATCH' || !stayedWithSameUserSince(ownerEpoch)) return false;
  const user = submission?.binding.owner?.user;
  const current = currentDraftScope(route);
  return Boolean(user && user === conflict.current?.user && user === current?.submission.binding.owner?.user
    && current.session === submission.session);
}

export function holdRejectedDraft(route: string, draft: Draft) {
  const owner = draft.submission?.binding.owner;
  const session = draft.submission?.session;
  if (!owner?.user || !session) return;
  const drafts = held.get(session) ?? new Map<string, Held>();
  const id = key(owner, route);
  drafts.delete(id);
  const saved: Held = { draft, revision: session.revision, expires: Date.now() + 15 * 60_000 };
  drafts.set(id, saved);
  if (drafts.size > 16) drafts.delete(drafts.keys().next().value!);
  held.set(session, drafts);

  // The owner may already have returned before the 409 arrived. Verify this draft
  // with a new read, without publishing a binding or reusing a pre-rejection summary.
  const current = currentDraftScope(route);
  if (!owner.workspace || current?.session !== session || current.id !== id) return;
  void gatewayRequest<CloudSummaryApiResponse>('account/summary').then(account => {
    if (account?.authenticated !== true || account.user?.id !== owner.user || account.activeWorkspace?.id !== owner.workspace
      || !isCurrentPrivateStorageEpoch(current.epoch) || captureChatSubmission(true)?.session !== session || drafts.get(id) !== saved) return;
    saved.verifiedEpoch = current.epoch;
    for (const listener of listeners) listener();
  }, () => {
    console.warn('Could not verify the account for a rejected chat draft');
  });
}

export function takeRejectedDraft(route: string) {
  const current = currentDraftScope(route);
  if (!current) return;
  const { epoch, submission, session, id } = current;
  const drafts = held.get(session);
  const saved = drafts?.get(id);
  // A stale tab can still show the original user when the server has already rejected that identity.
  if (!saved || (session.revision <= saved.revision && saved.verifiedEpoch !== epoch)) return;
  drafts!.delete(id);
  if (Date.now() < saved.expires) return { ...saved.draft, submission };
}

export function restoreRejectedChatDraft(route: string, queue: SuperAgentQueuedMessage[], actions: {
  applySeed: (draft: Draft) => void;
  edit: (item: SuperAgentQueuedMessage, submission?: ChatSubmission) => void;
  missing: () => void;
}) {
  const saved = takeRejectedDraft(route);
  if (!saved) return false;
  if (!saved.queueId) {
    actions.applySeed(saved);
    return true;
  }
  const item = queue.find(message => message.id === saved.queueId);
  if (item) {
    actions.edit({ ...item, ...saved }, saved.submission);
  } else {
    actions.applySeed({ text: saved.text });
    actions.missing();
  }
  return true;
}
