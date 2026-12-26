import { openBalanceGate } from '../motion/monetization/monetizationGateBus';
import { trackV2ElementClicked } from '../motion/trackingV2';
import { useV2RouteContext } from '../router/V2RouteContext';
import { newCampaignEntryId } from '../motion/campaignAttribution';

export function useCloudModelGate({ studioId, onGuestPick, onOpenChange, onRefreshRuntimes }: {
  studioId: 'super_agent' | 'game' | 'motion' | 'design';
  onGuestPick?: (entryId: string) => void;
  onOpenChange: (open: boolean) => void;
  onRefreshRuntimes?: () => void;
}) {
  const route = useV2RouteContext({ page: 'chat', studio: studioId });
  const trackGate = (entryId: string) => {
    trackV2ElementClicked({
      page: route.page, scene: route.scene, area: 'entitlement_gate',
      element: onGuestPick ? 'sign_in' : 'upgrade', hook_id: 'model_switcher_gate', entry_id: entryId,
    }, { studio: studioId });
  };
  const openGate = (plan?: 'go' | 'plus' | 'pro') => {
    const entryId = newCampaignEntryId();
    trackGate(entryId);
    onOpenChange(false);
    if (onGuestPick) return onGuestPick(entryId);
    openBalanceGate({
      reason: 'plan_not_included', requiredPlan: plan, hookId: 'model_picker_upgrade',
      studioId, entryId, modality: 'all', onRecovered: onRefreshRuntimes,
    });
  };
  return { openGate, trackGate };
}
