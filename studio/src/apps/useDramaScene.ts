import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { supportsDramaSceneReference } from '../../../shared/drama-ad-video';
import { isModelRunnableOnProvider } from '../../../shared/gateway';
import { useI18n } from '../i18n/I18n';
import { dramaVideoWarning, type DraftScriptItem, type PlannedDraft } from './dramaAdHelpers';
import type { useDramaAdModels } from './useDramaAdModels';
import { generateDramaScene, readDramaScene, WorkflowAppHttpError, WorkflowAppSessionUnavailable, type WorkflowAppSessionOwner } from './workflowAppsClient';

interface SceneOptions {
  activeDraft: PlannedDraft | null;
  setDrafts: Dispatch<SetStateAction<DraftScriptItem[]>>;
  owner?: WorkflowAppSessionOwner;
  models: ReturnType<typeof useDramaAdModels>;
  authRequired: boolean;
  submitting: boolean;
  triggerSignIn: (hook: 'studio_generate') => void;
  reportActionError: (error: unknown) => void;
  castUnitUsd?: number;
}

export function useDramaScene(options: SceneOptions) {
  const { t } = useI18n();
  const { activeDraft: draft, models, setDrafts, owner, reportActionError } = options;
  const model = models.selectedImageModel;
  const active = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const requests = active.current;
    return () => { for (const request of requests.values()) request.abort(); };
  }, [owner?.userId, owner?.workspaceId]);

  const warning = models.modelCheckWarning ??
    dramaVideoWarning(models.selectedVideoModel, [], t, [], [draft?.aspectRatio ?? '9:16']) ??
    (!model || !models.liveImageModels.some(item => item.id === model.id)
    ? t('Select an available image model.')
    : !supportsDramaSceneReference(models.selectedVideoModel, Boolean(draft?.productPhoto && !draft.templateId))
      ? t('Choose a video model that supports all reference images, including the scene.')
      : undefined);

  const submit = async (description: string, receipt?: string) => {
    if (!draft || options.submitting || active.current.has(draft.id) ||
        draft.sceneJob?.status === 'generating' || draft.scenePhoto?.status === 'uploading') return;
    if (options.authRequired) return options.triggerSignIn('studio_generate');
    if (!receipt) {
      if (warning || !model || draft.sceneJob || (!description.trim() && !draft.script.trim())) return;
      if (models.catalogProviders.length && !isModelRunnableOnProvider(model, models.catalogProviders)) {
        models.openLockedModelGate(model, 'image');
        return;
      }
    }

    const controller = new AbortController();
    const busy = { status: 'generating' as const, controller };
    const { signal } = controller;
    active.current.set(draft.id, controller);
    setDrafts(prev => prev.map(d => d.id === draft.id ? { ...d, sceneJob: busy } : d));
    const finish = (patch: Partial<Pick<DraftScriptItem, 'sceneJob' | 'scenePhoto'>>) => {
      setDrafts(prev => prev.map(d => d.sceneJob === busy ? { ...d, sceneJob: undefined, ...patch } : d));
    };
    let jobId = receipt;
    const pending = () => finish({ sceneJob: { status: 'unconfirmed', jobId } });
    try {
      let result = receipt ? await readDramaScene(receipt, signal) : await generateDramaScene({
        description, script: description.trim() ? '' : draft.script, aspectRatio: draft.aspectRatio ?? '9:16',
        imageModel: model!.id, requestId: crypto.randomUUID(), confirmed: true,
      }, owner, signal);
      jobId = receipt || result.jobId;
      const deadline = Date.now() + 5 * 60_000;
      while (result.state === 'pending' && jobId && Date.now() < deadline) {
        if (signal.aborted) return;
        await new Promise(resolve => setTimeout(resolve, 2500));
        if (signal.aborted) return;
        result = await readDramaScene(jobId, signal);
      }
      if (signal.aborted) return;
      if (result.state === 'pending' || result.state === 'unknown') return pending();
      if (result.state !== 'ready') {
        finish({});
        reportActionError(new Error(t('Scene image failed. No automatic retry.')));
        return;
      }
      finish({ scenePhoto: {
        status: 'ready', name: t('Scene image'), reference: result.reference,
        mimeType: result.mimeType, sizeBytes: result.sizeBytes,
      } });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof WorkflowAppSessionUnavailable) {
        finish({});
        reportActionError(error);
      } else if (!jobId && error instanceof WorkflowAppHttpError && error.status < 500) {
        finish({});
        if (error.reason === 'scene_aspect_ratio') {
          reportActionError(new Error(t('Choose an image model supporting the requested aspect ratio.')));
        } else if (error.reason === 'scene_image_model') {
          reportActionError(new Error(t('Select an available image model.')));
        } else if (error.reason === 'scene_description_length') {
          reportActionError(new Error(t('Enter a shorter scene description.')));
        } else reportActionError(error);
      } else pending();
    } finally {
      active.current.delete(draft.id);
    }
  };
  return {
    estimate: options.castUnitUsd,
    warning: options.authRequired ? undefined : warning,
    submit,
    check: () => {
      if (draft?.sceneJob?.status === 'unconfirmed' && draft.sceneJob.jobId) void submit('', draft.sceneJob.jobId);
    },
    dismiss: () => setDrafts(prev => prev.map(d => d.id === draft?.id && d.sceneJob?.status === 'unconfirmed'
      ? { ...d, sceneJob: undefined } : d)),
  };
}
