import { useEffect, useRef } from 'react';
import type { SuperAgentResourceAttachment } from '../../../shared/super-agent';
import { isMotionMedia } from './MotionMediaPicker';
import { resourceKey } from './ResourcePickerDialog';
import type { motionComposerTracking, MotionSource } from './motionComposerTracking';
import type { StudioPromptStarter } from './studioPromptStarters';

type MotionTracking = ReturnType<typeof motionComposerTracking>;

/** Report the Motion landing and each newly attached preview once it is visible in the draft. */
export function useMotionPreviewTracking({ visible, active, tracking, starters, media, localFiles }: {
  visible: boolean;
  active: boolean;
  tracking: MotionTracking;
  starters: StudioPromptStarter[] | null;
  media: SuperAgentResourceAttachment[];
  localFiles: File[];
}) {
  const pendingPreview = useRef<{ tracking: MotionTracking; source: MotionSource; item: File | string } | null>(null);
  function rememberFile(item: File, source: MotionSource) {
    pendingPreview.current = { tracking, source, item };
  }
  function rememberPreview(previous: SuperAgentResourceAttachment[], next: SuperAgentResourceAttachment[], source: MotionSource) {
    const item = next.find(a => isMotionMedia(a) && !previous.some(b => resourceKey(a) === resourceKey(b)));
    if (item) pendingPreview.current = { tracking, source, item: resourceKey(item) };
  }
  // The addition can land one render later, so check after every render and report at most once.
  useEffect(() => {
    const pending = pendingPreview.current;
    if (!pending) return;
    pendingPreview.current = null;
    const item = pending.item;
    if (active && visible && (typeof item === 'string'
      ? media.some(a => resourceKey(a) === item) : localFiles.includes(item))) {
      pending.tracking.preview(pending.source);
    }
  });
  useEffect(() => {
    if (visible) tracking.landing(starters ?? []);
  }, [tracking, visible, starters]);
  return { rememberFile, rememberPreview };
}
