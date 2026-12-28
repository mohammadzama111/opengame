import { useCallback, useMemo, useState } from 'react';
import { supportsDramaFrame } from '../../../shared/drama-ad-video';
import { isModelRunnableOnProvider, type Model } from '../../../shared/gateway';
import { usesInputImageRatio } from '../../../shared/generation-options';
import { activeSignupGrant } from '../../../shared/signup-grant';
import {
  DRAMA_AD_MODEL_PRESETS,
  findDramaAdModelPreset,
  type DramaAdModelPreset,
  type WorkflowAppRunRecord,
} from '../../../shared/workflow-apps';
import type { SelectOption } from '../components/ui/Select';
import { useI18n } from '../i18n/I18n';
import type { CloudAccountSummary } from '../motion/AccountSettings';
import { newCampaignEntryId } from '../motion/campaignAttribution';
import { guestMediaCatalog } from '../motion/guestMediaCatalog';
import {
  generationAccountPrompt,
  hasIncludedMediaAccess,
  isUnifiedCloudGateway,
  openDesignImageModelTier,
} from '../motion/imageMenuModels';
import { openBalanceGate } from '../motion/monetization/monetizationGateBus';
import { useVerifiedDramaCatalog } from './useVerifiedDramaCatalog';
import {
  buildPricingComparisonRows,
  fmtUsd,
  pickPreferredCatalogModel,
  portraitRatios,
  type DramaAspectRatio,
  PREFERRED_IMAGE_MODEL_IDS,
  PREFERRED_VIDEO_MODEL_IDS,
} from './dramaAdHelpers';

export function useDramaAdModels(
  account: CloudAccountSummary | null,
  bootstrapPresets: readonly DramaAdModelPreset[] | undefined,
  clips: readonly { readonly durationSec: number }[],
  ratios: readonly DramaAspectRatio[] = portraitRatios,
  retryRatio?: DramaAspectRatio,
) {
  const { t } = useI18n();
  const [modelPresetId, setModelPresetId] = useState<string>(DRAMA_AD_MODEL_PRESETS[0].id);
  const [selectedImageModelId, setSelectedImageModelId] = useState<string | null>(null);
  const [selectedVideoModelId, setSelectedVideoModelId] = useState<string | null>(null);

  const { catalog, checking, unavailable } = useVerifiedDramaCatalog(selectedVideoModelId, clips, ratios);
  const catalogProviders = useMemo(() => catalog?.status.providers ?? [], [catalog]);
  const unifiedCloudOnly = useMemo(() => isUnifiedCloudGateway(catalogProviders), [catalogProviders]);
  const accountPrompt = useMemo(() => generationAccountPrompt(catalogProviders), [catalogProviders]);
  const activeGrant = useMemo(() => {
    const grant = account?.state === 'signed-in' && !account.billingUnavailable ? account.signupGrantUsage : undefined;
    return hasIncludedMediaAccess(catalogProviders) ? undefined : activeSignupGrant(grant);
  }, [account, catalogProviders]);

  const previewCatalogNeeded = useMemo(() => {
    const primaryProvider = catalogProviders[0];
    return Boolean(
      catalog?.mode === 'opendesign' &&
        unifiedCloudOnly &&
        primaryProvider?.mediaEntitlement === 'not-included' &&
        !primaryProvider.hasBalance &&
        (primaryProvider.plan === 'free' || primaryProvider.plan === 'go'),
    );
  }, [catalog?.mode, catalogProviders, unifiedCloudOnly]);

  const liveImageModels = useMemo(
    () => (catalog?.models ?? []).filter((m) => m.modality === 'image'),
    [catalog?.models],
  );
  const liveVideoModels = useMemo(
    () => (catalog?.models ?? []).filter((m) => m.modality === 'video'),
    [catalog?.models],
  );
  const pickerImageModels = useMemo(() => {
    if (!previewCatalogNeeded) return liveImageModels;
    const liveIds = new Set(liveImageModels.map((m) => m.id));
    const previews = guestMediaCatalog.models.filter((m) => m.modality === 'image' && !liveIds.has(m.id));
    return [...liveImageModels, ...previews];
  }, [liveImageModels, previewCatalogNeeded]);
  const catalogVideoModels = useMemo(() => {
    if (!previewCatalogNeeded) return liveVideoModels;
    const liveIds = new Set(liveVideoModels.map((m) => m.id));
    const previews = guestMediaCatalog.models.filter((m) => m.modality === 'video' && !liveIds.has(m.id));
    return [...liveVideoModels, ...previews];
  }, [liveVideoModels, previewCatalogNeeded]);
  const draftVideoModels = useMemo(
    () => catalogVideoModels.filter(model => ratios.every(ratio => supportsDramaFrame(model, ratio))),
    [catalogVideoModels, ratios],
  );
  const pickerVideoModels = useMemo(() => {
    // An empty picker falls back to static presets. Keep an incompatible-only
    // catalogue visible so the existing model warning blocks paid generation.
    if (!draftVideoModels.length) return catalogVideoModels;
    // The same picker serves a reopened clip and unfinished drafts. Keep a manual
    // choice visible across orientation changes so any incompatibility is explicit.
    return catalogVideoModels.filter(model => draftVideoModels.includes(model) ||
      model.id === selectedVideoModelId || model.modelId === selectedVideoModelId ||
      (retryRatio && supportsDramaFrame(model, retryRatio)));
  }, [catalogVideoModels, draftVideoModels, retryRatio, selectedVideoModelId]);

  const selectedImageModel = useMemo(
    () => pickPreferredCatalogModel(pickerImageModels, catalogProviders, PREFERRED_IMAGE_MODEL_IDS, selectedImageModelId),
    [pickerImageModels, catalogProviders, selectedImageModelId],
  );
  const selectedVideoModel = useMemo(
    () => selectedVideoModelId
      ? pickerVideoModels.find(m => m.id === selectedVideoModelId || m.modelId === selectedVideoModelId)
      : pickPreferredCatalogModel(draftVideoModels.length ? draftVideoModels : pickerVideoModels,
        catalogProviders, PREFERRED_VIDEO_MODEL_IDS, null, clips, ratios),
    [draftVideoModels, pickerVideoModels, catalogProviders, selectedVideoModelId, clips, ratios],
  );

  // A restored account can briefly receive the public catalogue before its live session is ready.
  const unverifiedAccount = account?.state === 'signed-in' && !previewCatalogNeeded &&
    (!selectedVideoModel || (selectedVideoModel.provider === 'opendesign' && selectedVideoModel.source === 'builtin'));
  const modelCheckWarning = checking
    ? t('Checking video model capabilities...')
    : unavailable || unverifiedAccount || (selectedVideoModelId && !selectedVideoModel)
      ? t('Video model unavailable. Refresh or choose another model.')
      : undefined;
  const alternativeVideoModels = useMemo(() => liveVideoModels.filter(model =>
    model.source !== 'builtin' && isModelRunnableOnProvider(model, catalogProviders)), [liveVideoModels, catalogProviders]);

  const openLockedModelGate = useCallback((lockedModel: Model, modality: 'image' | 'video') => {
    openBalanceGate({
      reason: 'plan_not_included',
      requiredPlan: openDesignImageModelTier(lockedModel) === 'pro' ? 'pro' : 'plus',
      pageName: 'creative_studio',
      studioId: 'motion',
      modality,
      entryId: newCampaignEntryId(),
      hookId: 'model_picker_upgrade',
    });
  }, []);

  const pickerPresets = useMemo(() => {
    const presets = bootstrapPresets?.length ? bootstrapPresets : DRAMA_AD_MODEL_PRESETS;
    if (pickerVideoModels.length) return presets;
    return presets.filter(({ modelId }) => !usesInputImageRatio(
      { provider: 'opendesign', modality: 'video', modelId }, [{ role: 'reference' }],
    ));
  }, [bootstrapPresets, pickerVideoModels]);

  const modelSelectOptions = useMemo<SelectOption[]>(
    () =>
      pickerPresets.map((preset) => ({
        value: preset.id,
        label: `${t(preset.label)} (${t('Est. per clip: {usd}', { usd: fmtUsd(preset.shotUsd) })})`,
        description: `${t(preset.discountBadge)} · ${t(preset.useCase)}`,
      })),
    [pickerPresets, t],
  );

  const pricingRows = useMemo(
    () =>
      buildPricingComparisonRows(
        pickerVideoModels,
        pickerPresets,
        selectedVideoModel?.modelId,
        modelPresetId,
      ),
    [pickerVideoModels, pickerPresets, selectedVideoModel?.modelId, modelPresetId],
  );

  const runVideoModelLabel = useCallback(
    (run: WorkflowAppRunRecord): string => {
      const explicitModelId = run.input.videoModel;
      if (explicitModelId) {
        const matched = catalogVideoModels.find((m) => m.modelId === explicitModelId || m.id === explicitModelId);
        if (matched) return matched.label;
        return explicitModelId;
      }
      return findDramaAdModelPreset(run.input.modelPresetId).label;
    },
    [catalogVideoModels],
  );

  return {
    modelPresetId,
    setModelPresetId,
    setSelectedImageModelId,
    setSelectedVideoModelId,
    modelCheckWarning,
    alternativeVideoModels,
    catalogProviders,
    unifiedCloudOnly,
    accountPrompt,
    activeGrant,
    previewCatalogNeeded,
    liveImageModels,
    liveVideoModels,
    pickerImageModels,
    pickerVideoModels,
    selectedImageModel,
    selectedVideoModel,
    modelSelectOptions,
    pricingRows,
    openLockedModelGate,
    runVideoModelLabel,
  };
}
