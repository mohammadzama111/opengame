import { readFileSync } from 'node:fs';
import {
  compileDramaAdVideoPromptWithSkill,
  detectDramaScriptLanguage,
  dialogueFromBeatLines,
  estimateNaturalShotDurationSec,
  expandChineseSpokenNumbersWithSkill,
  extractSoftRoleRosterFromSkill,
  normalizeBeatLines,
  parseDramaDirectorSkillMarkdown,
  type DramaDirectorSkillBundle,
  type DramaScriptLanguage,
  type DramaSoftRoleHint,
  type WorkflowAppDramaPlan,
  type WorkflowAppShotState,
} from '../../packages/workflow-apps-contracts/src/index.ts';
import type { Model } from '../../shared/gateway.ts';
import { generationOptions, usesInputImageRatio } from '../../shared/generation-options.ts';
import { MAX_GENERATION_PROMPT_LENGTH } from '../../shared/asset-limits.ts';

export {
  detectDramaScriptLanguage,
  dialogueFromBeatLines,
  estimateNaturalShotDurationSec,
  normalizeBeatLines,
  type DramaDirectorSkillBundle,
  type DramaScriptLanguage,
  type DramaSoftRoleHint,
};

let cachedSkillBundle: DramaDirectorSkillBundle | null = null;

export function loadDramaAdDirectorSkill(): DramaDirectorSkillBundle {
  if (cachedSkillBundle) return cachedSkillBundle;
  const raw = readFileSync(
    new URL('../../packages/workflow-apps-contracts/src/drama-director.md', import.meta.url),
    'utf8',
  );
  cachedSkillBundle = parseDramaDirectorSkillMarkdown(raw);
  return cachedSkillBundle;
}

export function extractSoftRoleRoster(script: string): DramaSoftRoleHint[] {
  return extractSoftRoleRosterFromSkill(script, loadDramaAdDirectorSkill());
}

export function expandChineseSpokenNumbers(text: string): string {
  return expandChineseSpokenNumbersWithSkill(text, loadDramaAdDirectorSkill());
}

export function compileDramaAdVideoPrompt(input: {
  readonly plan: WorkflowAppDramaPlan;
  readonly shot: Pick<WorkflowAppShotState, 'camera' | 'dialogue' | 'visualPrompt' | 'durationSec' | 'lines'>;
  readonly script?: string;
  readonly feedback?: string;
}): string {
  return compileDramaAdVideoPromptWithSkill(
    { ...input, maxLength: MAX_GENERATION_PROMPT_LENGTH },
    loadDramaAdDirectorSkill(),
  );
}

export function snapVideoDurationToModel(
  targetSec: number,
  model: Model | undefined,
  hasInputs: boolean,
): { readonly paramDuration?: number; readonly effectiveSec: number } {
  const clampedTarget = Math.max(4, Math.min(15, Math.round(targetSec || 5)));
  if (!model) return { effectiveSec: clampedTarget };
  const opts = generationOptions(model, hasInputs);
  const durationField = opts?.fields.find((f) => f.key === 'duration');
  if (!durationField) return { effectiveSec: clampedTarget };
  if (durationField.kind === 'number') {
    const min = typeof durationField.min === 'number' ? durationField.min : 4;
    const max = typeof durationField.max === 'number' ? durationField.max : 10;
    const step = typeof durationField.step === 'number' && durationField.step > 0 ? durationField.step : 1;
    const clamped = Math.max(min, Math.min(max, clampedTarget));
    const snapped = Math.round((clamped - min) / step) * step + min;
    const finalSec = Math.max(min, Math.min(max, snapped));
    return { paramDuration: finalSec, effectiveSec: finalSec };
  }
  const numericChoices = (durationField.choices ?? [])
    .map((c) => Number(c.value))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (numericChoices.length === 0) {
    const fallback = typeof durationField.default === 'number' && durationField.default > 0 ? durationField.default : 5;
    return { effectiveSec: Math.round(fallback) };
  }
  const chosen = numericChoices.find((v) => v >= clampedTarget) ?? numericChoices[numericChoices.length - 1];
  return { paramDuration: chosen, effectiveSec: chosen };
}

export function shouldSendGenerateAudioTrue(model: Model | undefined, hasInputs: boolean): boolean {
  if (!model) return false;
  const opts = generationOptions(model, hasInputs);
  return Boolean(opts?.fields.some((f) => f.key === 'generate_audio' && f.kind === 'boolean'));
}

export function resolveDramaAdVideoTarget(input: {
  readonly liveModels: readonly Model[];
  readonly preferredModelId: string;
  readonly fallbackModelIds?: readonly string[];
  readonly aspectRatio: string;
  readonly turnaroundAssetId?: string;
  readonly turnaroundVersionId?: string;
}): {
  readonly matchedVideoModel?: Model;
  readonly resolvedVideoModelId: string;
  readonly turnaroundRef: Array<{ assetId: string; versionId: string; role: 'reference' | 'first_frame' }>;
  readonly resolvedRatio?: string;
  readonly enableAudioToggle: boolean;
} {
  const videoCandidates = [input.preferredModelId, ...(input.fallbackModelIds ?? [])];
  const liveVideoModels = input.liveModels.filter((m) => m.modality === 'video');
  const matchedVideoModel =
    videoCandidates
      .map((candidate) => liveVideoModels.find((m) => m.modelId === candidate))
      .find((m): m is Model => Boolean(m)) ?? liveVideoModels[0];
  const resolvedVideoModelId = matchedVideoModel?.modelId ?? input.preferredModelId;
  const prefersReferenceRole =
    matchedVideoModel === undefined ||
    matchedVideoModel.maxInputImages === undefined ||
    matchedVideoModel.maxInputImages > 1;
  const turnaroundRefRole = prefersReferenceRole ? ('reference' as const) : ('first_frame' as const);
  const turnaroundRef =
    input.turnaroundAssetId && input.turnaroundVersionId
      ? [{ assetId: input.turnaroundAssetId, versionId: input.turnaroundVersionId, role: turnaroundRefRole }]
      : [];
  const hasInputs = turnaroundRef.length > 0;
  const videoGenOpts = matchedVideoModel ? generationOptions(matchedVideoModel, hasInputs) : undefined;
  const ratioField = videoGenOpts?.fields.find((f) => f.key === 'ratio');
  const enableAudioToggle = shouldSendGenerateAudioTrue(matchedVideoModel, hasInputs);
  const omitVideoRatio =
    (hasInputs && turnaroundRefRole === 'first_frame') ||
    (matchedVideoModel ? usesInputImageRatio(matchedVideoModel, turnaroundRef, {}) : false);

  let resolvedRatio: string | undefined;
  if (!omitVideoRatio) {
    if (!matchedVideoModel) {
      resolvedRatio = input.aspectRatio;
    } else if (ratioField) {
      const choices = (ratioField.choices ?? []).map((c) => String(c.value));
      if (choices.length === 0 || choices.includes(input.aspectRatio)) {
        resolvedRatio = input.aspectRatio;
      } else if (typeof ratioField.default === 'string' && choices.includes(ratioField.default)) {
        resolvedRatio = ratioField.default;
      }
    }
  }
  return { matchedVideoModel, resolvedVideoModelId, turnaroundRef, resolvedRatio, enableAudioToggle };
}
