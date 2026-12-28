import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChatSubmission } from '../../../shared/chat-submission';
import { captureChatSubmission } from '../motion/chatOwner';
import { getPrivateAccountLeaveEpoch } from '../motion/swrCache';

/** Keep ownership independent of the guest login and replay policy. */
export function useGuestChatOwner(
  scope: string,
  identity: string,
  hasDraft: boolean,
  guest: boolean,
  submission: ChatSubmission | undefined,
  notify: (workspace: boolean) => void,
) {
  const [initial] = useState(() => captureChatSubmission(true));
  const origin = useRef<{ scope: string; signedIn: boolean; submission?: ChatSubmission } | null>(null);
  if (!hasDraft || origin.current?.scope !== scope) origin.current = null;
  if (hasDraft && !origin.current) {
    origin.current = { scope, signedIn: !guest, submission: submission ?? captureChatSubmission(true) };
  }
  if (origin.current && !guest) origin.current.signedIn = true;
  const privateDraft = guest && Boolean(origin.current?.signedIn || submission?.binding.owner);

  // Returning to identical text or the same account must not revive an old Send.
  const epoch = getPrivateAccountLeaveEpoch();
  const draft = useMemo(() => ({ identity, epoch, scope, hasDraft }), [identity, epoch, scope, hasDraft]);
  const pending = useRef<{ draft: typeof draft; submission?: ChatSubmission; restoring?: boolean } | null>(null);
  useLayoutEffect(() => {
    const intent = pending.current;
    if (!intent || intent.draft === draft) return;
    // A redirect applies the saved draft in the commit following restoration.
    pending.current = intent.restoring && draft.hasDraft && intent.draft.scope === draft.scope && intent.draft.epoch === draft.epoch
      ? { draft, submission: intent.submission } : null;
  }, [draft]);

  const login = origin.current?.submission;
  return {
    privateDraft,
    pinLogin() { pending.current = { draft, submission: login }; },
    pinRedirect() { pending.current = { draft, submission: initial, restoring: true }; },
    submit(send: (owner?: ChatSubmission) => Promise<void>) {
      const intent = pending.current;
      pending.current = null;
      if (!intent || intent.draft !== draft || draft.epoch !== getPrivateAccountLeaveEpoch()) return;
      const expected = intent.submission?.binding.owner;
      const current = captureChatSubmission(true)?.binding.owner;
      if (!intent.submission && !current) return send();
      if (expected && expected.user === current?.user && expected.workspace === current.workspace) return send(intent.submission);
      notify(Boolean(expected && expected.user === current?.user));
    },
  };
}
