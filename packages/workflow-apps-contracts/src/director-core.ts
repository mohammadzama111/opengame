import {
  extractDramaScriptSpeakers,
  type WorkflowAppDramaPlan,
  type WorkflowAppPlanBeat,
  type WorkflowAppPlanLine,
  type WorkflowAppShotState,
} from './types.ts';

export type DramaScriptLanguage = 'zh' | 'en' | 'other';

export interface DramaSoftRoleHint {
  readonly name: string;
  readonly voiceOnly: boolean;
}

export interface ZhVideoMeta {
  readonly dialogueLabel: string;
  readonly secondUnit: string;
  readonly openQuote: string;
  readonly closeQuote: string;
  readonly colon: string;
  readonly refinementLabel: string;
  readonly offscreenTokens: readonly string[];
  readonly digits: readonly string[];
  readonly units: readonly string[];
  readonly point: string;
  readonly currencyUnits: readonly string[];
}

export interface EnVideoMeta {
  readonly dialogueLabel: string;
  readonly secondUnit: string;
  readonly openQuote: string;
  readonly closeQuote: string;
  readonly colon: string;
  readonly refinementLabel: string;
}

export interface DramaDirectorSkillBundle {
  readonly directorSkill: string;
  readonly videoGuideZh: string;
  readonly videoGuideZhSilent: string;
  readonly videoGuideEn: string;
  readonly videoGuideEnSilent: string;
  readonly videoGuideOther: string;
  readonly meta: {
    readonly zh: ZhVideoMeta;
    readonly en: EnVideoMeta;
  };
}

function extractMarkdownSection(markdown: string, name: string): string {
  const marker = new RegExp(`<!--\\s*section:\\s*${name}\\s*-->([\\s\\S]*?)<!--\\s*endsection\\s*-->`);
  const match = marker.exec(markdown);
  if (!match?.[1]) {
    throw new Error(`Missing required section "${name}" in drama-director.md`);
  }
  return match[1].trim();
}

export function parseDramaDirectorSkillMarkdown(markdown: string): DramaDirectorSkillBundle {
  return {
    directorSkill: extractMarkdownSection(markdown, 'director_skill'),
    videoGuideZh: extractMarkdownSection(markdown, 'video_guide_zh'),
    videoGuideZhSilent: extractMarkdownSection(markdown, 'video_guide_zh_silent'),
    videoGuideEn: extractMarkdownSection(markdown, 'video_guide_en'),
    videoGuideEnSilent: extractMarkdownSection(markdown, 'video_guide_en_silent'),
    videoGuideOther: extractMarkdownSection(markdown, 'video_guide_other'),
    meta: JSON.parse(extractMarkdownSection(markdown, 'video_meta_json')) as DramaDirectorSkillBundle['meta'],
  };
}

export function detectDramaScriptLanguage(text: string): DramaScriptLanguage {
  const cjkHanCount = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const kanaOrHangulCount = (text.match(/[\u3040-\u30ff\uac00-\ud7af]/g) ?? []).length;
  if (kanaOrHangulCount >= 4 && kanaOrHangulCount >= cjkHanCount * 0.25) return 'other';
  if (cjkHanCount >= 4) return 'zh';
  const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
  const nonAsciiLetterCount = (text.match(/[^\x00-\x7f]/g) ?? []).length;
  if (nonAsciiLetterCount >= 6 && nonAsciiLetterCount > latinCount) return 'other';
  return 'en';
}

export function extractSoftRoleRosterFromSkill(
  script: string,
  skill: DramaDirectorSkillBundle,
): DramaSoftRoleHint[] {
  const { offscreenTokens } = skill.meta.zh;
  const enOffscreenRe = /^(?:narrator|voiceover|vo|v\.o\.|subtitle|announcer|off-?camera)$/i;
  const offscreenCueRe = new RegExp(
    `(?:[\\(\\uff08][^\\)\\uff09]*(?:${offscreenTokens.join('|')}|vo|v\\.o\\.|off-?camera)[^\\)\\uff09]*[\\)\\uff09]|^(?:${offscreenTokens.join('|')})$)`,
    'i',
  );
  const stripParensRe = /[(\uff08][^)\uff09]{1,18}[)\uff09]/g;

  const roster = new Map<string, { voiceOnly: boolean }>();
  for (const rawLine of script.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^[(\uff08[].+[)\uff09\]]$/.test(line)) continue;
    const match = /^([^:\uff1a]{1,36})[:\uff1a]\s*(.+)$/.exec(line);
    if (!match) continue;
    const rawPrefix = match[1].trim();
    const isOffscreen = offscreenCueRe.test(rawPrefix) || enOffscreenRe.test(rawPrefix);
    const cleanedPrefix = rawPrefix.replace(stripParensRe, '').trim();
    const speakers = extractDramaScriptSpeakers(cleanedPrefix || rawPrefix);
    for (const speaker of speakers) {
      if (!speaker) continue;
      const pureVoiceName = enOffscreenRe.test(speaker) || offscreenTokens.includes(speaker);
      const existing = roster.get(speaker);
      if (!existing) {
        roster.set(speaker, { voiceOnly: isOffscreen || pureVoiceName });
      } else if (!isOffscreen && !pureVoiceName) {
        existing.voiceOnly = false;
      }
    }
  }
  return [...roster.entries()].slice(0, 10).map(([name, info]) => ({ name, voiceOnly: info.voiceOnly }));
}

function integerToChineseSpoken(num: number, digits: readonly string[], units: readonly string[]): string {
  if (!Number.isInteger(num) || num < 0 || num > 99_999) return String(num);
  if (num === 0) return digits[0];
  if (num < 10) return digits[num];
  if (num < 20) return `${units[1]}${num % 10 === 0 ? '' : digits[num % 10]}`;

  const chars = String(num).split('').map((d) => Number(d));
  let out = '';
  let zeroPending = false;
  for (let i = 0; i < chars.length; i += 1) {
    const d = chars[i];
    const unitPos = chars.length - 1 - i;
    if (d === 0) {
      zeroPending = out.length > 0;
    } else {
      if (zeroPending) {
        out += digits[0];
        zeroPending = false;
      }
      out += digits[d] + (units[unitPos] ?? '');
    }
  }
  return out;
}

export function expandChineseSpokenNumbersWithSkill(text: string, skill: DramaDirectorSkillBundle): string {
  const { digits, units, point, currencyUnits } = skill.meta.zh;
  const unitGroup = currencyUnits.join('|');
  const priceUnit = currencyUnits[0];
  let out = text.replace(
    new RegExp(`(\\d{1,5})${priceUnit}(\\d{1,2})`, 'g'),
    (_m, whole: string, frac: string) =>
      `${integerToChineseSpoken(Number(whole), digits, units)}${priceUnit}${frac
        .split('')
        .map((c) => digits[Number(c)] ?? c)
        .join('')}`,
  );
  out = out.replace(
    new RegExp(`(\\d{1,5})\\.(\\d{1,2})(${unitGroup})`, 'g'),
    (_m, whole: string, frac: string, unit: string) =>
      `${integerToChineseSpoken(Number(whole), digits, units)}${point}${frac
        .split('')
        .map((c) => digits[Number(c)] ?? c)
        .join('')}${unit}`,
  );
  out = out.replace(
    new RegExp(`(\\d{1,5})(${unitGroup})`, 'g'),
    (_m, whole: string, unit: string) => `${integerToChineseSpoken(Number(whole), digits, units)}${unit}`,
  );
  return out;
}

export function estimateNaturalShotDurationSec(
  input: {
    readonly lines?: readonly WorkflowAppPlanLine[];
    readonly dialogue?: string;
    readonly requestedDurationSec?: number;
  },
  lang: DramaScriptLanguage,
): number {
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
  const cjkCount = (trimmed.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) ?? []).length;
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const estimated =
    lang === 'zh' || cjkCount >= 4
      ? Math.ceil(cjkCount / 4.2 + 1.4)
      : Math.ceil(wordCount / 2.4 + 1.4);
  return Math.max(4, Math.min(10, Math.max(baseRequested, estimated)));
}

function buildFallbackLinesFromDialogue(dialogue: string, durationSec: number): WorkflowAppPlanLine[] {
  const trimmed = dialogue.trim();
  if (!trimmed) return [];
  const rawSegments = trimmed
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const count = Math.max(1, rawSegments.length);
  const span = Math.max(1, durationSec - 0.3);
  return rawSegments.map((seg, idx) => {
    const match = /^([^:\uff1a]{1,24})[:\uff1a]\s*(.+)$/.exec(seg);
    const speaker = match ? (extractDramaScriptSpeakers(match[1])[0] ?? match[1].trim()) : '';
    const text = match ? match[2].trim() : seg;
    const startSec = Number((0.1 + (span * idx) / count).toFixed(2));
    return { speaker, text, startSec };
  });
}

function formatStartSec(startSec: number): string {
  const clamped = Math.max(0, Number.isFinite(startSec) ? startSec : 0.1);
  return Number(clamped.toFixed(2)).toString();
}

export function compileDramaAdVideoPromptWithSkill(
  input: {
    readonly plan: WorkflowAppDramaPlan;
    readonly shot: Pick<WorkflowAppShotState, 'camera' | 'dialogue' | 'visualPrompt' | 'durationSec' | 'lines'>;
    readonly script?: string;
    readonly feedback?: string;
    readonly maxLength?: number;
  },
  skill: DramaDirectorSkillBundle,
): string {
  const sampleText = [
    input.script ?? '',
    input.shot.dialogue ?? '',
    ...(input.shot.lines ?? []).map((l) => l.text),
    input.plan.continuityNote ?? '',
    input.shot.visualPrompt ?? '',
  ].join('\n');
  const lang = detectDramaScriptLanguage(sampleText);

  const rawLines: readonly WorkflowAppPlanLine[] =
    input.shot.lines && input.shot.lines.length > 0
      ? input.shot.lines.filter((l) => l.text.trim().length > 0)
      : buildFallbackLinesFromDialogue(input.shot.dialogue ?? '', input.shot.durationSec || 5);
  const hasDialogue = rawLines.length > 0;

  const guide =
    lang === 'zh'
      ? hasDialogue
        ? skill.videoGuideZh
        : skill.videoGuideZhSilent
      : lang === 'en'
        ? hasDialogue
          ? skill.videoGuideEn
          : skill.videoGuideEnSilent
        : hasDialogue
          ? skill.videoGuideOther
          : skill.videoGuideEnSilent;

  const parts: string[] = [guide];
  const continuity = input.plan.continuityNote?.trim();
  if (continuity) parts.push(continuity);

  const camera = input.shot.camera?.trim();
  const visual = input.shot.visualPrompt?.trim();
  if (visual) {
    parts.push(camera && !visual.includes(camera) ? `${camera} ${visual}` : visual);
  } else if (camera) {
    parts.push(camera);
  }

  const feedback = input.feedback?.trim();
  if (feedback) {
    const label = lang === 'zh' ? skill.meta.zh.refinementLabel : skill.meta.en.refinementLabel;
    parts.push(`${label}${feedback}`);
  }

  if (hasDialogue) {
    const m = lang === 'zh' ? skill.meta.zh : skill.meta.en;
    const formattedLines = rawLines.map((line) => {
      const spoken = lang === 'zh' ? expandChineseSpokenNumbersWithSkill(line.text.trim(), skill) : line.text.trim();
      const who = line.speaker.trim();
      const speakerPrefix = who ? `${who}${m.colon}` : '';
      return `${formatStartSec(line.startSec)}${m.secondUnit} ${speakerPrefix}${m.openQuote}${spoken}${m.closeQuote}`;
    });
    parts.push(`${m.dialogueLabel}${formattedLines.join(' ')}`);
  }

  return parts.join('\n').slice(0, input.maxLength ?? 4_000);
}

export function normalizeBeatLines(
  rawLines: unknown,
  durationSec: number,
  fallbackDialogue: string,
): WorkflowAppPlanLine[] {
  if (Array.isArray(rawLines) && rawLines.length > 0) {
    const parsed: WorkflowAppPlanLine[] = [];
    for (let i = 0; i < rawLines.length && i < 12; i += 1) {
      const item = rawLines[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 400) : '';
      if (!text) continue;
      const speaker = typeof rec.speaker === 'string' ? rec.speaker.trim().slice(0, 60) : '';
      const rawStart =
        typeof rec.startSec === 'number'
          ? rec.startSec
          : typeof rec.start === 'number'
            ? rec.start
            : 0.1 + i * Math.max(0.5, (durationSec - 0.3) / rawLines.length);
      const startSec = Number(
        Math.max(0, Math.min(Math.max(0.1, durationSec - 0.1), Number.isFinite(rawStart) ? rawStart : 0.1)).toFixed(2),
      );
      parsed.push({ speaker, text, startSec });
    }
    if (parsed.length > 0) return parsed;
  }
  return buildFallbackLinesFromDialogue(fallbackDialogue, durationSec);
}

export function dialogueFromBeatLines(lines: readonly WorkflowAppPlanLine[]): string {
  return lines
    .map((l) => (l.speaker ? `${l.speaker}: ${l.text}` : l.text))
    .join('\n')
    .trim();
}

export function formatSrtTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const p3 = (n: number) => String(n).padStart(3, '0');
  return `${p2(hours)}:${p2(minutes)}:${p2(seconds)},${p3(Math.min(999, millis))}`;
}

function wrapSubtitleText(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const hasCjk = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(clean);
  if (!hasCjk) {
    if (clean.length <= 34) return clean;
    const words = clean.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      if (current && current.length + 1 + w.length > 34) {
        lines.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) lines.push(current);
    return lines.join('\n');
  }
  const maxUnits = 11;
  if (clean.length <= maxUnits) return clean;
  const lines: string[] = [];
  let remaining = clean;
  while (remaining.length > maxUnits) {
    let splitAt = -1;
    const window = remaining.slice(0, maxUnits + 1);
    for (let i = window.length - 1; i >= 5; i -= 1) {
      if (/[\uFF0C\u3002\uFF01\uFF1F\u3001\uFF1B\uFF1A,!?;:\s]/.test(window[i])) {
        splitAt = i + 1;
        break;
      }
    }
    if (splitAt <= 0) splitAt = maxUnits;
    lines.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) lines.push(remaining);
  return lines.join('\n');
}

export function buildSrtFromBeats(beats: readonly Pick<WorkflowAppPlanBeat, 'durationSec' | 'dialogue' | 'lines'>[]): string {
  const cues: string[] = [];
  let cursor = 0;
  let seq = 1;
  for (const beat of beats) {
    const dur = Math.max(1, Number.isFinite(beat.durationSec) ? beat.durationSec : 5);
    const text = wrapSubtitleText(beat.dialogue ?? '');
    if (text) {
      const start = cursor;
      const end = cursor + dur - 0.08;
      cues.push(`${seq}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(Math.max(start + 0.5, end))}\n${text}`);
      seq += 1;
    }
    cursor += dur;
  }
  return `${cues.join('\n\n')}\n`;
}

export function extractJsonObjectFromText(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      // fail-open: candidate slice is not valid JSON; try fenced or brace-delimited fallback.
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced?.[1]) {
    const fromFence = tryParse(fenced[1].trim());
    if (fromFence) return fromFence;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  return null;
}
