import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DesignScenarioId } from '../../../../shared/design-project';
import { currentReturnToPath, retireUnclaimedStudioIntent } from '../../motion/authRecoveryStore';
import { subscribeStudioDraftReset } from '../../motion/studioDraftSession';
import { getPrivateSwrIdentity, subscribePrivateSwrIdentity } from '../../motion/swrCache';
import { useGuestLoginStatus } from '../../motion/useStudioDraftBoundary';
import { consumeGuestDraft, publicAttachments, useGuestDraftPageHide } from '../../utils/guestDraftStore';
import { useCloudDisklessMode, useIsKnownCloudGuest } from '../../utils/cloudRuntime';
import type { SelectedBrandKit } from '../BrandKitPicker';

type Selection = { id: string; title: string };

export function useDesignBrief(scene: DesignScenarioId | undefined) {
  const [brief, setBrief] = useState('');
  const [selectedBrandKit, setSelectedBrandKit] = useState<SelectedBrandKit | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<Selection[]>([]);
  const [selectedTemplates, setSelectedTemplates] = useState<Selection[]>([]);
  const [manualPrompt, setManualPrompt] = useState<string | null>(null);
  const [mention, setMention] = useState<{ start: number; end: number; query: string } | null>(null);

  const previousScene = useRef(scene);
  useEffect(() => {
    if (previousScene.current !== scene) {
      setSelectedTemplates([]);
      setSelectedSkills([]);
      previousScene.current = scene;
    }
    setManualPrompt(null);
    setMention(null);
  }, [scene]);

  const cloud = useCloudDisklessMode();
  const guest = useIsKnownCloudGuest();
  const scope = useSyncExternalStore(subscribePrivateSwrIdentity, getPrivateSwrIdentity);
  const loginStatus = useGuestLoginStatus();
  const hasSavedDraft = Boolean(brief.trim() || selectedBrandKit?.catalogId || selectedSkills.length || selectedTemplates.length);
  const clearBackup = useGuestDraftPageHide(guest && !!scene && !loginStatus, () => {
    const catalogId = selectedBrandKit?.catalogId;
    const attachments = publicAttachments([
      ...selectedTemplates.map(({ id, title }) => ({ kind: 'design-template' as const, id, title })),
      ...selectedSkills.map(({ id, title }) => ({ kind: 'design-skill' as const, id, title })),
      ...(catalogId ? [{ kind: 'brand-kit' as const, id: 'catalog:' + catalogId, title: selectedBrandKit.name }] : []),
    ]);
    return {
      hasSavedDraft,
      serializedDraft: JSON.stringify({ composer: 'design', text: brief, attachments, returnTo: currentReturnToPath(), savedAt: Date.now() }),
    };
  });
  const resetBrief = useCallback(() => {
    clearBackup();
    setBrief('');
    setSelectedTemplates([]);
    setSelectedSkills([]);
    setSelectedBrandKit(null);
    setManualPrompt(null);
    setMention(null);
  }, [clearBackup]);
  useEffect(() => subscribeStudioDraftReset(resetBrief, retireUnclaimedStudioIntent), [resetBrief]);
  useEffect(() => {
    if (!hasSavedDraft) clearBackup();
  }, [hasSavedDraft, clearBackup]);

  const hasLiveBrief = Boolean(brief || selectedBrandKit || hasSavedDraft);
  useEffect(() => {
    if (!scene || !cloud || loginStatus || (!guest && !scope)) return;
    const saved = consumeGuestDraft('design');
    if (!saved || hasLiveBrief) return;
    const attachments = saved.attachments ?? [];
    setBrief(saved.text);
    setSelectedTemplates(attachments.filter(item => item.kind === 'design-template'));
    setSelectedSkills(attachments.filter(item => item.kind === 'design-skill'));
    const kit = attachments.find(item => item.kind === 'brand-kit');
    if (kit) {
      const id = kit.id.slice('catalog:'.length);
      setSelectedBrandKit({ id, catalogId: id, name: kit.title, category: 'Brand Kit', description: '', swatches: [], tags: [] });
    }
  }, [scene, cloud, guest, scope, loginStatus, hasLiveBrief]);

  return {
    brief, setBrief, selectedBrandKit, setSelectedBrandKit, selectedSkills, setSelectedSkills,
    selectedTemplates, setSelectedTemplates, manualPrompt, setManualPrompt, mention, setMention, resetBrief,
  };
}
