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

/**
 * Snaps a desired shot duration onto the selected video model's actually supported `duration`
 * range or discrete choices so every video submission is both well-paced and 400-safe.
 */
export function snapVideoDurationToModel(
  targetSec: number,
  model: Model | undefined,
  hasInputs: boolean,
): { readonly paramDuration?: number; readonly effectiveSec: number } {
  const clampedTarget = Math.max(4, Math.min(15, Math.round(targetSec || 5)));
  if (!model) {
    return { effectiveSec: clampedTarget };
  }
  const opts = generationOptions(model, hasInputs);
  const durationField = opts?.fields.find((f) => f.key === 'duration');
  if (!durationField) {
    return { effectiveSec: clampedTarget };
  }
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
