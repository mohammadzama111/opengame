import { useEffect } from 'react';
import { Button } from 'open-design-ui/button';
import type { SuperAgentContextTag, SuperAgentPromptSegment, SuperAgentResourceAttachment } from '../../../shared/super-agent';
import { RemixIcon } from '../icons/RemixIcons';
import './socialTemplate.css';

export function useClearHomeGameOnSocialTemplate(
  isHomeComposer: boolean,
  attachments: readonly SuperAgentResourceAttachment[],
  clearHomeGame: () => void,
): void {
  const hasSocial = attachments.some(item => item.kind === 'social-template');
  useEffect(() => {
    if (isHomeComposer && hasSocial) clearHomeGame();
  }, [isHomeComposer, hasSocial, clearHomeGame]);
}

export function applyPreservedDraftSeed(params: {
  addition: string;
  existingText: string;
  hasSocialAttachment: boolean;
  hiddenInstructions?: string;
  contextTags?: SuperAgentContextTag[];
  setText: (next: string) => void;
  setSegments: (next: SuperAgentPromptSegment[]) => void;
  setInlineMentions: (next: SuperAgentResourceAttachment[]) => void;
  clearInlineKeys: () => void;
  setPlainText: (next: string) => void;
  setPendingHidden: (next: string | undefined) => void;
  setPendingTags: (next: SuperAgentContextTag[] | undefined) => void;
  scrollTop: () => void;
  focusComposer: () => void;
}): void {
  const trimmed = params.addition.trim();
  if (trimmed) {
    const combined = params.existingText.trim() ? `${params.existingText.trimEnd()}\n${trimmed}` : trimmed;
    params.setText(combined);
    params.setSegments([]);
    params.setInlineMentions([]);
    params.clearInlineKeys();
    params.setPlainText(combined);
  }
  params.setPendingHidden(
    params.hasSocialAttachment ? undefined : (params.hiddenInstructions?.trim() || undefined),
  );
  if (params.contextTags?.length) {
    params.setPendingTags(params.contextTags);
  }
  params.scrollTop();
  requestAnimationFrame(params.focusComposer);
}

export function applyFullDraftSeed(params: {
  text: string;
  hiddenInstructions?: string;
  contextTags?: SuperAgentContextTag[];
  remix?: boolean;
  setText: (next: string) => void;
  setSegments: (next: SuperAgentPromptSegment[]) => void;
  setInlineMentions: (next: SuperAgentResourceAttachment[]) => void;
  clearInlineKeys: () => void;
  setPlainText: (next: string) => void;
  setPendingHidden: (next: string | undefined) => void;
  setPendingTags: (next: SuperAgentContextTag[] | undefined) => void;
  resetModeOptions: () => void;
  applyMode: () => void;
  triggerRemixAttention: () => void;
  focusComposer: () => void;
}): void {
  params.setText(params.text);
  params.setSegments([]);
  params.setInlineMentions([]);
  params.clearInlineKeys();
  params.setPlainText(params.text);
  params.setPendingHidden(params.hiddenInstructions?.trim() || undefined);
  params.setPendingTags(params.contextTags?.length ? params.contextTags : undefined);
  params.resetModeOptions();
  params.applyMode();
  if (params.remix) params.triggerRemixAttention();
  requestAnimationFrame(params.focusComposer);
}

export function mergeSocialHandoffAttachments(
  existing: readonly SuperAgentResourceAttachment[],
  incoming: readonly SuperAgentResourceAttachment[] | undefined,
  keepExisting: boolean,
  resourceKey: (att: Pick<SuperAgentResourceAttachment, 'kind' | 'id' | 'versionId'>) => string,
): SuperAgentResourceAttachment[] {
  const incomingHasSocial = (incoming ?? []).some(att => att.kind === 'social-template');
  const next: SuperAgentResourceAttachment[] = keepExisting
    ? (incomingHasSocial ? existing.filter(att => att.kind !== 'social-template') : [...existing])
    : [];
  for (const att of incoming ?? []) {
    if (!next.some(item => resourceKey(item) === resourceKey(att))) {
      next.push(att);
    }
  }
  return next;
}

export function findSocialTemplateAttachment(
  attachments: readonly SuperAgentResourceAttachment[],
): SuperAgentResourceAttachment | undefined {
  return attachments.find(att => att.kind === 'social-template');
}

export function buildSocialTemplateHiddenDirective(
  attachments: readonly SuperAgentResourceAttachment[],
): string | undefined {
  const att = findSocialTemplateAttachment(attachments);
  if (!att) return undefined;
  return `Use social-viral video template "${att.title}" (id="${att.id}"). Call opendesign_catalog(kind="templates", action="get", studio="motion", category="social-viral", id="${att.id}") first and follow its authoritative recipe and guardrails verbatim.`;
}

export function getSocialUploadChipLabel(
  attachments: readonly SuperAgentResourceAttachment[],
): string | null {
  const socialTemplate = attachments.find(att => att.kind === 'social-template' && Boolean(att.uploadLabel));
  if (!socialTemplate?.uploadLabel) return null;
  const hasAttachedImage = attachments.some(att =>
    (att.kind === 'asset' && att.modality === 'image')
    || (att.kind === 'file' && (
      att.mimeType?.startsWith('image/')
      || /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(att.filePath ?? att.title ?? '')
    )),
  );
  return hasAttachedImage ? null : socialTemplate.uploadLabel;
}

export function SocialTemplateUploadChip({
  label,
  onUploadClick,
}: {
  label: string | null;
  onUploadClick: () => void;
}) {
  if (!label) return null;
  return (
    <Button
      variant="plain"
      type="button"
      className="om-sa-attachment-chip om-sa-social-upload-chip"
      onClick={onUploadClick}
    >
      <RemixIcon name="image-line" size={13} />
      <span>{label}</span>
    </Button>
  );
}
