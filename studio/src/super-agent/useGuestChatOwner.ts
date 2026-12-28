import { useRef, useState, type MutableRefObject } from 'react';
import type { ChatSubmission } from '../../../shared/chat-submission';
import { captureChatSubmission } from '../motion/chatOwner';

/** Keep ownership independent of the guest login and replay policy. */
export function useGuestChatOwner(
  scope: string,
  hasDraft: boolean,
  guest: boolean,
  submissionRef: MutableRefObject<ChatSubmission | undefined>,
  notify: (workspace: boolean) => void,
) {
  // Redirect recovery starts a new document. Its first verified account binds
  // this reference even if the composer is still waiting for a runtime.
  const [initial] = useState(() => captureChatSubmission(true));
  const pending = useRef(initial);
  const origin = useRef<{ scope: string; signedIn: boolean; submission?: ChatSubmission } | null>(null);
  if (!hasDraft || origin.current?.scope !== scope) origin.current = null;
  if (hasDraft && !origin.current) {
    origin.current = { scope, signedIn: !guest, submission: submissionRef.current ?? captureChatSubmission(true) };
  }
  if (origin.current && !guest) origin.current.signedIn = true;
  const privateDraft = guest && Boolean(origin.current?.signedIn || submissionRef.current?.binding.owner);
  // Capture the binding in the login callback's closure. A guest binding is
  // populated once, so a late callback cannot adopt a second login.
  const submission = origin.current?.submission;
  return {
    privateDraft,
    pinLogin() { pending.current = submission; },
    verify() {
      const expected = pending.current?.binding.owner;
      const current = captureChatSubmission(true)?.binding.owner;
      submissionRef.current = pending.current;
      if (!pending.current && !current) return true;
      if (expected && expected.user === current?.user && expected.workspace === current.workspace) return true;
      notify(Boolean(expected && expected.user === current?.user));
      return false;
    },
  };
}
