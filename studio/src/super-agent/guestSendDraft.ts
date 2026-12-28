import { useEffect, useEffectEvent } from 'react';
import { getPrivateAccountLeaveEpoch } from '../motion/swrCache';
import { guestLogoutRevision, saveGuestSendDraft } from '../utils/guestSendDraftSession';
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
    || draft.projectStarterId || draft.motionGallery || cloneUrl);
}

// Sidebar sign-in and full-page fallbacks can leave without invoking the composer's Send handler.
// In-place sign-in keeps the live editor. A redirect started by Send already has a richer backup.
export function useGuestDraftOnPageHide(enabled: boolean, getDraft: () => GuestSendDraft, cloneUrl: string) {
  const leaveEpoch = getPrivateAccountLeaveEpoch();
  const save = useEffectEvent(() => {
    if (!enabled || leaveEpoch !== getPrivateAccountLeaveEpoch()) return;
    const draft = getDraft();
    if (hasGuestDraft(draft, cloneUrl)) return saveGuestSendDraft(draft, { onlyIfEmpty: true });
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
  }, [enabled, leaveEpoch]);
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
