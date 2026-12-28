import { useEffect, useEffectEvent, useState } from 'react';
import { getPrivateAccountLeaveEpoch } from '../motion/swrCache';
import { discardGuestSendDraft, guestLogoutRevision, saveGuestSendDraft, takeGuestLoginRedirect } from '../utils/guestSendDraftSession';
import type { SuperAgentResourceAttachment } from '../../../shared/super-agent';
import { motionSkills } from '../motion/skillCatalog';
import type { GuestDraftRestorePayload } from './instantStarterComposer';
import type { MotionGallerySelection } from './ModeResourceShowcase';

export type GuestSendDraft = GuestDraftRestorePayload<MotionGallerySelection> & {
  attachments?: SuperAgentResourceAttachment[];
  hiddenInstructions?: string;
  supportsChoiceCard?: boolean;
};

export function hasGuestDraft(draft: GuestSendDraft, cloneUrl: string) {
  return Boolean(draft.text.trim() || draft.attachments?.length || draft.gameTemplate || draft.templateAttachment
    || draft.projectStarterId || draft.motionGallery || cloneUrl
    || draft.modeOptions?.explicitOptionKeys?.some(key => key !== 'mode' && key !== 'codingWorkdir'));
}

// A suspended tab can miss both the initial sign-in and the subsequent logout. Reuse the
// workspace's owner reset for the live editor and all parked drafts, even if only B is observed.
export function useComposerDraftOwner(cloud: boolean) {
  const leaveEpoch = getPrivateAccountLeaveEpoch();
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!cloud) return;
    let revision = guestLogoutRevision();
    const reconcile = () => {
      const next = guestLogoutRevision();
      if (next === revision) return;
      revision = next;
      discardGuestSendDraft();
      setEpoch(value => value + 1);
    };
    const controller = new AbortController();
    window.addEventListener('pageshow', reconcile, { signal: controller.signal });
    window.addEventListener('storage', reconcile, { signal: controller.signal });
    document.addEventListener('visibilitychange', reconcile, { signal: controller.signal });
    return () => controller.abort();
  }, [cloud, leaveEpoch]);
  // Hydration and balance refreshes preserve the editor. Leaving a verified account retires it.
  return cloud ? `cloud:${leaveEpoch}:${epoch}` : 'local';
}

// Sidebar sign-in and full-page fallbacks can leave without invoking the composer's Send handler.
// Read the latest editor on departure, unless this same login has a richer Send handoff.
export function useGuestDraftOnPageHide(enabled: boolean, getDraft: (entryId?: string) => GuestSendDraft, cloneUrl: string, draftOwner?: string) {
  const leaveEpoch = getPrivateAccountLeaveEpoch();
  const save = useEffectEvent(() => {
    if (!enabled || leaveEpoch !== getPrivateAccountLeaveEpoch()) return;
    const login = takeGuestLoginRedirect();
    if (!login) return;
    const draft = getDraft(login.entryId);
    if (hasGuestDraft(draft, cloneUrl)) return saveGuestSendDraft(draft);
  });
  useEffect(() => {
    if (!enabled) return;
    const revision = guestLogoutRevision();
    let cancel: (() => void) | undefined;
    const hide = () => {
      if (revision === guestLogoutRevision()) cancel = save();
    };
    const show = () => cancel?.();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [enabled, leaveEpoch, draftOwner]);
}

// Carry public catalog chips only. Private assets, files and project references stay on their original host.
export function guestAttachments(items?: SuperAgentResourceAttachment[]): SuperAgentResourceAttachment[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap<SuperAgentResourceAttachment>(item => {
    if (!item || typeof item.id !== 'string' || !item.id || typeof item.title !== 'string') return [];
    const { kind, id, title, scenario } = item;
    if (kind === 'brand-kit') {
      return id.startsWith('catalog:') && id.slice('catalog:'.length).trim() ? [{ kind, id, title }] : [];
    }
    if (kind === 'skill') {
      const skill = motionSkills.find(entry => entry.id === id);
      return skill ? [{ id, kind, title: skill.title }] : [];
    }
    if (kind !== 'design-template' && kind !== 'motion-template' && kind !== 'design-skill') return [];
    return [{ id, title, kind, scenario: typeof scenario === 'string' ? scenario : undefined }];
  });
}
