import type { CloudAccountSummary } from '../motion/cloudAccountTypes';
import { openBalanceGate } from '../motion/monetization/monetizationGateBus';
import { confirmedOwner, ownsSend, usesHostedLogin, type SendOwner } from '../utils/loginResume';

// Keep the verified binding on both chat creation and the legacy first-turn call.
export type LoginSubmission = {
  binding: { owner: SendOwner };
  resumed: true;
  conflict?: boolean;
};

export function submitGuestMessage(
  requestId: string, account: CloudAccountSummary | null, home: boolean, incomplete: boolean, reportIncomplete: () => void,
  submit: (behavior?: undefined, submission?: LoginSubmission, requestId?: string) => Promise<void>,
) {
  if (!usesHostedLogin() || !home) return submit();
  const owner = account && confirmedOwner(account);
  if (!owner || !ownsSend(owner)) return;
  if (incomplete) return reportIncomplete();
  if (account?.hasBalance === false) {
    openBalanceGate({ reason: 'insufficient_balance', pageName: 'explore' });
    return;
  }
  return submit(undefined, { binding: { owner }, resumed: true }, requestId);
}
