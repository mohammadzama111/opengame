import type { CanvasNodeData, ModelDescriptor, SpeechVoiceMetadata, SpeechVoiceOption } from './types.ts';

export type SpeechData = Pick<CanvasNodeData, 'model' | 'providerId' | 'mode' | 'audioTrackKind' | 'voiceId' |
  'speakerVoice' | 'voiceSource' | 'previousVoice' | 'takeHistory' | 'outputAssets'>;

export function voiceOptionId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' && record.id.trim()
    ? record.id.trim()
    : typeof record.voice_id === 'string' && record.voice_id.trim()
      ? record.voice_id.trim()
      : '';
  return id || undefined;
}

export function normalizeSpeechVoiceMetadata(value: unknown): SpeechVoiceMetadata | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = voiceOptionId(record);
  if (!id) return null;
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : undefined;
  const language = typeof record.language === 'string' && record.language.trim() ? record.language.trim() : undefined;
  const gender = typeof record.gender === 'string' && record.gender.trim() ? record.gender.trim() : undefined;
  const style = typeof record.style === 'string' && record.style.trim() ? record.style.trim() : undefined;
  const previewUrl = typeof record.preview_url === 'string' && record.preview_url.trim()
    ? record.preview_url.trim()
    : typeof record.previewUrl === 'string' && record.previewUrl.trim()
      ? record.previewUrl.trim()
      : undefined;
  return {
    id,
    ...(name ? { name } : {}),
    ...(language ? { language } : {}),
    ...(gender ? { gender } : {}),
    ...(style ? { style } : {}),
    ...(previewUrl ? { preview_url: previewUrl } : {}),
  };
}

export function canUseBuiltInVoice(model?: ModelDescriptor) {
  const caps = model?.capabilities;
  return model?.providerKind === 'openai-compatible' && !caps?.voices?.length && !caps?.defaultVoice && !caps?.voiceRequired;
}

// Editing preserves existing IDs, including a voice whose catalog is unavailable.
// Only a new shot may inherit the declared default. Validate availability before running.
export function speechSelection(model: ModelDescriptor | undefined, data: SpeechData) {
  const speaker = data.speakerVoice?.trim();
  const id = data.voiceId?.trim();
  const requested = speaker || id;
  const conflict = speaker && id && speaker !== id;
  const hasNamedVoice = data.voiceSource === 'selected' || data.voiceSource === 'default' ||
    data.previousVoice || data.takeHistory?.some(take => take.voiceId);
  const hasVoiceover = (asset: { role?: string }) => !asset.role || asset.role === 'voiceover';
  const hasHistory = hasNamedVoice || data.voiceSource === 'unconfirmed' ||
    data.takeHistory?.some(take => !take.outputAssets?.length || take.outputAssets.some(hasVoiceover)) ||
    data.outputAssets?.some(hasVoiceover);
  const caps = model?.capabilities;
  const top = model as (ModelDescriptor & { voices?: SpeechVoiceOption[]; defaultVoice?: string }) | undefined;
  const rawVoices = caps?.voices?.length ? caps.voices : (Array.isArray(top?.voices) ? top.voices : []);
  const voiceList = rawVoices
    .map(voiceOptionId)
    .filter((voiceId): voiceId is string => Boolean(voiceId));
  const preferred = caps?.defaultVoice ?? (typeof top?.defaultVoice === 'string' ? top.defaultVoice : undefined);
  const voice = requested || (!hasHistory && preferred && (voiceList.length ? voiceList : [preferred]).includes(preferred.trim())
    ? preferred.trim() : undefined);
  const source = requested ? data.voiceSource === 'default' ? 'default' : 'selected' : voice ? 'default' : undefined;
  return { requested, conflict, hasNamedVoice, hasHistory, voice, source } as const;
}
