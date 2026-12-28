import { modelReferenceLimit, type Model } from './gateway.ts';
import { generationOptions } from './generation-options.ts';

export function supportsDramaReference(model: Model): boolean {
  if (model.maxInputImages === 0 || model.nativeOptions?.max_input_images === 0) return false;
  const roles = model.nativeOptions?.image_roles;
  if (Array.isArray(roles) && roles.length) {
    return roles.some(role => role === 'reference' || role === 'reference_image');
  }
  if (model.maxInputImages === undefined && model.nativeOptions?.max_input_images === undefined) return true;
  return modelReferenceLimit(model) > 1;
}

type DramaDurations = { min: number; max: number; step: number } | { choices: number[] } | { fixed: number };

export function dramaDurations(model: Model, hasInputs = true): DramaDurations | undefined {
  const field = generationOptions(model, hasInputs)?.fields.find(f => f.key === 'duration')
    ?? model.generationOptions?.fields.find(f => f.key === 'duration');
  if (!field) return undefined;
  if (field.kind === 'number') {
    const min = field.min ?? 4;
    const max = field.max ?? Math.max(min, 15);
    const step = field.step && field.step > 0 ? field.step : 1;
    return { min, max, step };
  }
  const choices = [...new Set((field.choices ?? [])
    .map(c => Number(c.value))
    .filter(v => Number.isFinite(v) && v > 0))].sort((a, b) => a - b);
  if (choices.length) return { choices };
  const fallback = typeof field.default === 'number' && field.default > 0 ? field.default : 5;
  return { fixed: Math.round(fallback) };
}

export function snapVideoDurationToModel(
  targetSec: number,
  model: Model | undefined,
  hasInputs: boolean,
): { readonly paramDuration?: number; readonly effectiveSec: number } {
  const target = Math.round(targetSec || 5);
  const durations = model && dramaDurations(model, hasInputs);
  if (!durations) return { effectiveSec: Math.max(4, Math.min(15, target)) };
  if ('fixed' in durations) return { effectiveSec: durations.fixed };
  if ('choices' in durations) {
    const chosen = durations.choices.find(value => value >= target) ?? durations.choices[durations.choices.length - 1];
    return { paramDuration: chosen, effectiveSec: chosen };
  }
  const { min, max, step } = durations;
  const index = Math.max(0, Math.min(Math.floor((max - min) / step), Math.round((target - min) / step)));
  const snapped = min + step * index;
  return { paramDuration: snapped, effectiveSec: snapped };
}

/**
 * Returns the maximum clip duration (in whole seconds) supported by the selected video model
 * for the current user/tier catalog entry, or undefined when the catalog omits duration limits.
 */
export function maxDramaClipSeconds(model: Model | undefined, hasInputs = true): number | undefined {
  if (!model || model.modality !== 'video') return undefined;
  const opts = generationOptions(model, hasInputs);
  const durationField = opts?.fields.find((f) => f.key === 'duration');
  if (!durationField) return undefined;
  if (durationField.kind === 'number') {
    const max = typeof durationField.max === 'number' && Number.isFinite(durationField.max)
      ? Math.floor(durationField.max)
      : undefined;
    return max !== undefined && max >= 4 ? max : undefined;
  }
  const numericChoices = (durationField.choices ?? [])
    .map((c) => Number(c.value))
    .filter((v) => Number.isFinite(v) && v >= 4);
  if (!numericChoices.length) return undefined;
  return Math.floor(Math.max(...numericChoices));
}
