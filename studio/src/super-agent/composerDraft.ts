import type { ChatSubmission } from '../../../shared/chat-submission';
import type { SuperAgentContextTag, SuperAgentResourceAttachment } from '../../../shared/super-agent';
import type { ComposerExample } from './composerExample';
import type { ComposerSnapshot } from './ConversationPromptEditor';
import type { ModeComposerOptions } from './ModeComposerControls';
import type { MotionGallerySelection, SuperAgentCreationModeId } from './ModeResourceShowcase';

// A failed Home read can precede the first verified account. Sign-out in that
// window retires the session even when the studio's verified owner never changed.
export function expiredHandoff(submission?: ChatSubmission) {
  return submission?.unconfirmed && submission.canDispatch?.(submission) === false;
}

export type ComposerDraft = ComposerSnapshot & {
  submission?: ChatSubmission;
  attachments: SuperAgentResourceAttachment[];
  hiddenInstructions?: string;
  contextTags?: SuperAgentContextTag[];
  modeId: SuperAgentCreationModeId | null;
  modeOptions: ModeComposerOptions;
  appliedMoneyDefaultPortrait: boolean;
  editedKeys: string[];
  starter: string | MotionGallerySelection | null;
  example: ComposerExample | null;
};
