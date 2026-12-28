import { unwrapDialogueRow } from '../../shared/drama-ad-cues.ts';
import type { DramaScriptPlan } from '../../shared/drama-ad-timeline.ts';
import type { DramaVoiceReading, WorkflowAppDramaPlan } from '../../shared/workflow-apps.ts';

type Readings = WorkflowAppDramaPlan['voiceReadings'];

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function label(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 80 &&
    !/[\p{Cc}\p{Zl}\p{Zp}：:"“”]/u.test(value);
}

export function directorCast(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(label).map(name => name.trim()))] : [];
}

// The director may identify a non-spoken cue only by quoting a complete
// original row. A fragment, a paraphrase or a shifted array cannot drop text.
function readVoice(raw: unknown, text: string, script: string, rows: Set<string>): DramaVoiceReading | undefined {
  const item = object(raw);
  if (!item) return;
  if ('direction' in item) {
    if (typeof item.direction !== 'string' || 'speaker' in item) return;
    const row = unwrapDialogueRow(item.direction.trim());
    if (!rows.has(row)) return;
    const sourceText = /^[^:：]+[:：](.+)$/u.exec(row)?.[1].trim();
    if (sourceText === text && text && script.indexOf(text) === script.lastIndexOf(text)) {
      return { direction: text };
    }
    return;
  }
  const { speaker, delivery } = item;
  if (label(speaker) && (delivery === 'on' || delivery === 'off' || delivery === 'group')) {
    return { speaker: speaker.trim(), delivery };
  }
}

/** Optional semantic readings from the same storyboard turn, never rewritten dialogue or timing. */
export function directorReadings(script: string, timeline: DramaScriptPlan, shots: unknown[]): Readings {
  const rows = new Set(script.split(/\r\n?|\n/u).map(row => unwrapDialogueRow(row.trim())));
  const result = timeline.shots.map(({ lines }, i) => {
    const voices = object(shots[i])?.voices;
    if (!Array.isArray(voices) || !lines.length || voices.length !== lines.length) return null;
    const parsed = lines.map((line, j) => readVoice(voices[j], line.text, script, rows));
    return parsed.every((v): v is DramaVoiceReading => v !== undefined) ? parsed : null;
  });
  if (!result.some(Boolean)) return;
  // Never erase a script's entire soundtrack on a metadata-only classification.
  if (!timeline.shots.some(({ lines }, i) => lines.length && (!result[i] || result[i].some(v => 'speaker' in v)))) return;
  return result;
}

/** Reapply the stored reading to the original slots at generation and on resume. */
export function withDirectorVoices(timeline: DramaScriptPlan, readings: Readings): DramaScriptPlan {
  if (!readings) return timeline;
  const shots = timeline.shots.map((shot, i) => {
    const voices = readings[i];
    if (!voices || voices.length !== shot.lines.length) return shot;
    const lines = shot.lines.flatMap((line, j) => {
      const v = voices[j];
      if ('direction' in v) return v.direction === line.text ? [] : [line];
      return [{ speaker: v.speaker, text: line.text, startSec: line.startSec,
        ...(v.delivery === 'off' && { offscreen: true as const }) }];
    });
    return { ...shot, lines };
  });
  return { ...timeline, shots };
}
