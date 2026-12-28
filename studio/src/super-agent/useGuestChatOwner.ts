import { useRef } from 'react';
import type { ChatSubmission } from '../../../shared/chat-submission';
import { captureChatSubmission } from '../motion/chatOwner';

/** Keep ownership independent of the guest login and replay policy. */
export function useGuestChatOwner(
  scope: string,
  hasDraft: boolean,
  guest: boolean,
  submission: ChatSubmission | undefined,
  notify: (workspace: boolean) => void,
) {
  const origin = useRef<{ scope: string; signedIn: boolean; submission?: ChatSubmission } | null>(null);
  if (!hasDraft || origin.current?.scope !== scope) origin.current = null;
  if (hasDraft && !origin.current) {
    origin.current = { scope, signedIn: !guest, submission: submission ?? captureChatSubmission(true) };
  }
  if (origin.current && !guest) origin.current.signedIn = true;
  const privateDraft = guest && Boolean(origin.current?.signedIn || submission?.binding.owner);

  // The login lifecycle grants permission. Keep the draft's original binding through uploads and dispatch.
  const owner = origin.current?.submission;
  return {
    privateDraft,
    submit(send: (owner?: ChatSubmission) => Promise<void>) {
      const expected = owner?.binding.owner;
      const current = captureChatSubmission(true)?.binding.owner;
      if (!owner && !current) return send();
      if (expected && expected.user === current?.user && expected.workspace === current.workspace) return send(owner);
      notify(Boolean(expected && expected.user === current?.user));
    },
  };
}
