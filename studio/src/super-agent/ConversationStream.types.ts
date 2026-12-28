import type { ReactNode, Ref } from 'react';
import type { AgentRuntimeInfo } from '../../../shared/agent-runtimes';
import type { GameCard } from '../../../shared/game-contract';
import type { LocalAgent } from '../../../shared/local-agents';
import type { SuperAgentActionCard, SuperAgentArtifact, SuperAgentChat, SuperAgentChatSummary, SuperAgentChoiceCardResponse, SuperAgentContextTag, SuperAgentDesignModuleId, SuperAgentEngine, SuperAgentFileOperation, SuperAgentFollowUpMode, SuperAgentInteractionTrack, SuperAgentPermissionMode, SuperAgentPromptSegment, SuperAgentResourceAttachment, SuperAgentResourceCounts } from '../../../shared/super-agent';
import type { ComposerCommandId } from './ComposerMentionMenu';
import type { InstantStarterHandoff, InstantStarterMatch, InstantStarterRunOrigin } from './instantStarterPool';
import type { InstantHandoffExtras } from './instantStarterComposer';
import type { LeaderboardOrigin } from '../motion/game/gameTracking';
import type { AccountHandoffResume } from './useAccountHandoff';
import type { SuperAgentTurnFeedbackSubmit } from './ExecutionTimeline';
import type { SuperAgentPendingSubmission } from './optimisticHandoff';
import type { SuperAgentCreationModeId } from './ModeResourceShowcase';
import type { SuperAgentMotionHandoffOptions } from '../../../shared/capability-hub';

import type { DraftStudio, AgentSelection } from './ConversationStream';
export interface ConversationStreamProps {
  active?: boolean;
  catalogComposerRef?: Ref<(conversationId: string, prompt: string) => void>;
  chat: SuperAgentChat | null;
  externalPendingSubmission?: SuperAgentPendingSubmission | null;
  /** Route-selected chat ID; changes before `chat` finishes loading when switching conversations. */
  routedChatId?: string | null;
  /** Monotonic task scope key from the workspace; stays unchanged when a blank draft materializes in-place. */
  composerScopeKey?: number;
  draftStudio?: DraftStudio | null;
  draftOwner?: string;
  conversations?: SuperAgentChatSummary[];
  activeArtifacts?: SuperAgentArtifact[];
  requestedMode?: SuperAgentCreationModeId | null;
  requestedModeExplicit?: boolean;
  homeVisit?: number;
  requestedDesignModule?: SuperAgentDesignModuleId | null;
  browseGameTemplates?: boolean;
  browseGameNews?: boolean;
  isGameStudioRoute?: boolean;
  playingGameId?: string | null;
  externalMirrorGame?: GameCard | null;
  takingOverExternalGame?: boolean;
  onTakeOverExternalGame?: (game: GameCard) => void;
  onOpenExternalMirrorPreview?: () => void;
  loading: boolean;
  loadFailed: boolean;
  sending: boolean;
  stopping?: boolean;
  modelSwitching?: boolean;
  sidebarOpen: boolean;
  viewerOpen: boolean;
  activeViewerArtifactId?: string | null;
  counts: SuperAgentResourceCounts | null;
  attachments: SuperAgentResourceAttachment[];
  draftSeed?: {
    id: number;
    text: string;
    requestId?: string;
    gameBriefRequestId?: string;
    remix?: boolean;
    hiddenInstructions?: string;
    contextTags?: SuperAgentContextTag[];
    mode?: SuperAgentCreationModeId;
    designModule?: SuperAgentDesignModuleId;
    motionOptions?: SuperAgentMotionHandoffOptions;
  } | null;
  gameTemplateSeed?: { id: number; game: GameCard } | null;
  agents: LocalAgent[];
  agentsLoaded?: boolean;
  runtimes?: AgentRuntimeInfo[];
  runtimesLoading?: boolean;
  onRefreshRuntimes?: () => void;
  localDirectAvailable?: boolean;
  /** The app (host_agent bucket) whose MCP call opened this page, when known. */
  launchHostAgent?: string | null;
  onHostPromptCopied?: (copied: boolean) => void;
  selection: AgentSelection;
  permissionMode: SuperAgentPermissionMode;
  followUpBehavior?: SuperAgentFollowUpMode;
  onBack?: () => void;
  onChangeRequestedMode?: (mode: SuperAgentCreationModeId | null, designModule?: SuperAgentDesignModuleId | null) => void;
  onPlayGame?: (game: GameCard, leaderboardOrigin?: LeaderboardOrigin) => void;
  onDeployGame?: (game: GameCard) => void;
  onRemixGame?: (game: GameCard) => void | Promise<GameCard | null | void>;
  /** Sends a ready-made edit request about one game, attaching that game whatever the draft holds. */
  onSendGamePrompt?: (artifact: SuperAgentArtifact, prompt: string) => Promise<boolean>;
  latestRemixedGame?: GameCard | null;
  onSurpriseMe?: () => void;
  onGameLibraryCount?: (count: number | undefined) => void;
  onPreloadGameFeed?: (target?: 'surprise') => void;
  onRetryLoad: () => void;
  onOpenSidebar: () => void;
  onToggleViewer: () => void;
  onRenameChat: (title: string) => Promise<void> | void;
  onChangeSelection: (next: AgentSelection) => void;
  onChangePermissionMode?: (next: SuperAgentPermissionMode) => void;
  onSend: (
    text: string,
    meta?: {
      segments?: SuperAgentPromptSegment[];
      hiddenInstructions?: string;
      contextTags?: SuperAgentContextTag[];
      mode?: SuperAgentCreationModeId;
      workingDir?: string;
      overrideAttachments?: SuperAgentResourceAttachment[];
      initialArtifact?: Partial<SuperAgentArtifact>;
      followUpBehavior?: SuperAgentFollowUpMode;
      /** One ID for creating the game, the conversation and the first turn, so a resend finds all three again. */
      requestId?: string;
      keepDraftAttachments?: boolean;
      engine?: SuperAgentEngine;
      model?: string;
      interactionTrack?: SuperAgentInteractionTrack;
      supportsChoiceCard?: boolean;
      choiceCardResponse?: SuperAgentChoiceCardResponse;
    },
  ) => Promise<boolean>;
  onRunInstantStarter?: (promptText: string, match: InstantStarterMatch, origin?: InstantStarterRunOrigin) => void;
  onResolveInstantHandoff?: (input: { choiceOptionId?: string; customFollowUpText?: string }) => InstantStarterHandoff | null;
  onHandoffInstantStarter?: (handoff: InstantStarterHandoff, extras?: InstantHandoffExtras) => Promise<boolean>;
  onUpdateQueued?: (
    queueId: string,
    patch: {
      text: string;
      segments?: SuperAgentPromptSegment[];
      attachments: SuperAgentResourceAttachment[];
      contextTags?: SuperAgentContextTag[];
      hiddenInstructions?: string;
      mode?: SuperAgentCreationModeId | null;
      workingDir?: string;
    },
  ) => Promise<boolean>;
  onDeleteQueued?: (queueId: string) => Promise<void> | void;
  onSendQueuedNow?: (queueId: string) => Promise<void> | void;
  onStop: () => void;
  onApprove: (approvalId: string, accepted: boolean, alwaysAllow?: boolean) => void;
  onResourcesUploaded?: () => void;
  onAttachmentsChange: (next: SuperAgentResourceAttachment[]) => void;
  onOpenArtifactId: (artifactId: string) => void;
  onOpenChangedFile?: (file: SuperAgentFileOperation) => void;
  onPreviewAttachment: (attachment: SuperAgentResourceAttachment) => void;
  onOpenFilePath?: (filePath: string, label?: string) => void;
  onOpenWebUrl?: (url: string) => void;
  onCopyText: (text: string) => void;
  onNotify?: (message: string, tone?: 'info' | 'error') => void;
  onRateTurn?: (input: SuperAgentTurnFeedbackSubmit) => Promise<void> | void;
  onRunCommand?: (command: ComposerCommandId) => void;
  onOpenAccountSettings?: () => void;
  onTriggerActionCard?: (card: SuperAgentActionCard) => void;
  onResumeAfterAccount?: AccountHandoffResume;
  onOpenActionCardSettings?: (card: SuperAgentActionCard, target: 'account' | 'api_key') => void;
  homeTemplates?: ReactNode;
  onOpenMcp?: () => void;
  onError: (message: string) => void;
}
