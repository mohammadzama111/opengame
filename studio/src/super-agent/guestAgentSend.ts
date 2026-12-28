import { claimedOwner, ownsSend, usesHostedLogin, type SendOwner } from '../utils/loginResume';

// Keep the verified binding on both chat creation and the legacy first-turn call.
export type LoginSubmission = {
  binding: { owner: SendOwner };
  resumed: true;
  conflict?: boolean;
};

export function submitGuestMessage(
  requestId: string, home: boolean, incomplete: boolean, reportIncomplete: () => void,
  submit: (behavior?: undefined, submission?: LoginSubmission, requestId?: string) => Promise<void>,
) {
  if (!usesHostedLogin() || !home) return submit();
  const owner = claimedOwner();
  if (!owner || !ownsSend(owner)) return;
  if (incomplete) return reportIncomplete();
  return submit(undefined, { binding: { owner }, resumed: true }, requestId);
}
