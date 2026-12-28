import { readFileSync } from 'node:fs';
import {
  compileDramaAdVideoPromptWithSkill,
  detectDramaScriptLanguage,
  dialogueFromBeatLines,
  estimateNaturalShotDurationSec as estimateNaturalShotDurationSecV1,
  expandChineseSpokenNumbersWithSkill,
  fitBeatLinesToDuration,
  normalizeBeatLines,
  parseDramaDirectorSkillMarkdown,
  type DramaDirectorSkillBundle,
  type DramaScriptLanguage,
  type DramaSoftRoleHint,
  type WorkflowAppDramaPlan,
  type WorkflowAppPlanLine,
  type WorkflowAppShotState,
} from '../../packages/workflow-apps-contracts/src/index.ts';
import { MAX_GENERATION_PROMPT_LENGTH } from '../../shared/asset-limits.ts';
import { speechUnits } from '../../shared/drama-ad-speech.ts';
import { templateTimeline } from '../../shared/drama-ad-template.ts';
import {
  isDramaTimingHeader,
  isDramaVoiceOnly,
  planDramaScript,
  splitDramaDialogue,
  type DramaTimelineMode,
} from '../../shared/drama-ad-timeline.ts';
import { supportsDramaReference } from '../../shared/drama-ad-video-options.ts';
import type { Model } from '../../shared/gateway.ts';
import { generationOptions, usesInputImageRatio } from '../../shared/generation-options.ts';
import { extractDramaScriptSpeakers } from '../../shared/workflow-apps.ts';

export { snapVideoDurationToModel } from '../../shared/drama-ad-video-options.ts';
export {
  detectDramaScriptLanguage,
  dialogueFromBeatLines,
  fitBeatLinesToDuration,
  normalizeBeatLines,
  type DramaDirectorSkillBundle,
  type DramaScriptLanguage,
  type DramaSoftRoleHint,
};

/** Use the same price, punctuation and turn costs for Pilot-authored freeform beats. */
export function estimateDramaSpeechSeconds(lines: readonly string[]): number {
  return lines.reduce(
    (sum, text, i) => sum + (i ? 0.1 : 0) + speechUnits(i, '', text, true).reduce((total, unit) => total + unit.adSeconds, 0),
    0,
  );
}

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
  const roster = new Map<string, { voiceOnly: boolean }>();
  for (const rawLine of script.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || isDramaTimingHeader(line) || /^[(\uff08[].+[)\uff09\]]$/.test(line)) continue;
    const match = /^([^:\uff1a]{1,64})[:\uff1a]\s*(.+)$/.exec(line);
    if (!match) continue;
    const rawPrefix = match[1].trim();
    const speakers = extractDramaScriptSpeakers(rawPrefix);
    for (const speaker of speakers) {
      const isOffscreen = isDramaVoiceOnly(rawPrefix) || isDramaVoiceOnly(speaker);
      const existing = roster.get(speaker);
      if (!existing) {
        roster.set(speaker, { voiceOnly: isOffscreen });
      } else if (!isOffscreen) {
        existing.voiceOnly = false;
      }
    }
  }
  return [...roster.entries()].slice(0, 10).map(([name, info]) => ({ name, voiceOnly: info.voiceOnly }));
}

export function expandChineseSpokenNumbers(text: string): string {
  return expandChineseSpokenNumbersWithSkill(text, loadDramaAdDirectorSkill());
}

/**
 * Estimates a natural clip duration (4–10s) from spoken dialogue density without imposing
 * any rigid validation or rejection on user scripts.
 */
export function estimateNaturalShotDurationSec(
  input: {
    readonly lines?: readonly WorkflowAppPlanLine[];
    readonly dialogue?: string;
    readonly requestedDurationSec?: number;
  },
  lang: DramaScriptLanguage,
  timingVersion: 1 | 2 = 2,
): number {
  if (timingVersion === 1) {
    return estimateNaturalShotDurationSecV1(input, lang);
  }
  const spokenText =
    input.lines && input.lines.length > 0
      ? input.lines.map((l) => l.text).join(' ')
      : (input.dialogue ?? '');
  const trimmed = spokenText.trim();
  const baseRequested =
    typeof input.requestedDurationSec === 'number' &&
    Number.isFinite(input.requestedDurationSec) &&
    input.requestedDurationSec > 0
      ? Math.round(input.requestedDurationSec)
      : 5;
  if (!trimmed) {
    return Math.max(4, Math.min(10, baseRequested));
  }
  const spoken = input.lines?.length ? input.lines.map((l) => l.text) : [trimmed];
  const estimated = Math.ceil(estimateDramaSpeechSeconds(spoken) + 0.25);
  return Math.max(4, Math.min(10, Math.max(baseRequested, estimated)));
}

/**
 * Compiles a director-grade per-shot video prompt combining language-matched guide,
 * shared continuity note, camera choreography, product/device staging rules, and timed speech.
 */
export function compileDramaAdVideoPrompt(input: {
  readonly plan: WorkflowAppDramaPlan;
  readonly shot: Pick<WorkflowAppShotState, 'camera' | 'dialogue' | 'visualPrompt' | 'durationSec' | 'lines'> & {
    readonly index?: number;
  };
  readonly script?: string;
  readonly feedback?: string;
  readonly hasProductReference?: boolean;
}): string {
  return compileDramaAdVideoPromptWithSkill(
    { ...input, maxLength: MAX_GENERATION_PROMPT_LENGTH, isVoiceOnly: isDramaVoiceOnly },
    loadDramaAdDirectorSkill(),
  );
}

/**
 * Returns `true` when the selected video model exposes an explicit `generate_audio` toggle
 * (e.g., Seedance 2.5 / 2.6). Models with permanently locked-on audio (`magi-2`, `wan-2.7`)
 * omit the toggle field and generate native audio automatically.
 */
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
    matchedVideoModel === undefined || supportsDramaReference(matchedVideoModel);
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
    if (!matchedVideoModel || !ratioField) {
      resolvedRatio = input.aspectRatio;
    } else {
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

/** Check the persisted payload again before paying for media, including after a pause or a reroll. */
export function verifyDramaSourceTimeline(
  script: string,
  maxShots: number,
  shots: readonly Pick<WorkflowAppShotState, 'index' | 'dialogue' | 'lines' | 'durationSec' | 'retryPart'>[],
  mode?: DramaTimelineMode,
  templateId?: WorkflowAppDramaPlan['templateId'],
): void {
  const sources = templateId === 'commerce-dialogue/yam-v1'
    ? templateTimeline(script)?.shots ?? []
    : templateId === 'commerce-dialogue'
      ? templateTimeline(script, 'variant')?.shots ?? []
      : planDramaScript(script, maxShots, mode).shots;
  const expected: { durationSec: number; lines: readonly WorkflowAppPlanLine[] }[] = [];
  for (const [i, source] of sources.entries()) {
    const next = shots[expected.length]?.retryPart;
    if (!next || templateId) {
      expected.push(source);
      continue;
    }
    const second = shots[expected.length + 1]?.retryPart;
    const restSec = source.durationSec - next.firstSec;
    if (
      next.sourceIndex !== i + 1 ||
      next.part !== 1 ||
      second?.sourceIndex !== i + 1 ||
      second.part !== 2 ||
      next.firstSec !== second.firstSec ||
      ![4, 5].includes(next.firstSec) ||
      ![4, 5].includes(restSec)
    ) {
      throw new Error('Invalid retry clip pair. Please recheck the storyboard.');
    }
    const [a, b] = splitDramaDialogue(source.lines, source.durationSec, next.firstSec);
    expected.push({ durationSec: next.firstSec, lines: a }, { durationSec: restSec, lines: b });
  }
  if (!expected.length || expected.length !== shots.length) {
    throw new Error('Storyboard no longer matches the script. Please replan before generating.');
  }
  for (const [i, shot] of shots.entries()) {
    const source = expected[i];
    const lines = shot.lines ?? [];
    if (
      shot.index !== i + 1 ||
      shot.durationSec !== source.durationSec ||
      shot.dialogue !== dialogueFromBeatLines(source.lines) ||
      lines.length !== source.lines.length ||
      lines.some(
        (line, j) =>
          line.speaker !== source.lines[j].speaker ||
          (templateId && line.offscreen !== source.lines[j].offscreen) ||
          line.text !== source.lines[j].text ||
          line.startSec !== source.lines[j].startSec,
      )
    ) {
      throw new Error(`Dialogue or timing mismatch at shot ${i + 1}. Please replan before generating.`);
    }
  }
}
