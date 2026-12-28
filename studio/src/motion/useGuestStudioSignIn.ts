import type { Model } from '../../../shared/gateway';
import type { AssetDraft } from './AssetComposer';
import { consumeGenerationResume, prepareGenerationResume, snapshot, useGenerationClaim, usesGenerationDialog, type GenerationClaim } from './studioGenerationResume';
import { trackV2ElementViewed } from './trackingV2';
import { useI18n } from '../i18n/I18n';
import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { isDesktopApp } from '../utils/platformHost';
import { startAccountLogin } from './accountLogin';
import type { EntitlementHookId } from './entitlementModalBus';
import {
  armGuestStudioAutoSubmit,
  clearGuestStudioAutoSubmit,
  currentReturnToPath,
  savePersistedStudioDraft,
} from './authRecoveryStore';

export interface GuestStudioSignInParams {
  active: boolean;
  isGuest: boolean;
  draftKey: string | undefined;
  cloudWeb: boolean;
  mountedRef: MutableRefObject<boolean>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  onError: (message: string) => void;
  errorMessage: string;
}

export interface StartGuestStudioSignInRequest {
  draftKey: string | undefined;
  shouldArm: boolean;
  draft: AssetDraft;
  preview?: Model;
  armModelId?: string;
  hookId: EntitlementHookId;
  entryId: string;
  studioId?: string;
  modality?: 'image' | 'video' | 'audio';
  workType: string;
}

export function useGuestStudioSignIn({
  active,
  isGuest,
  draftKey,
  cloudWeb,
  mountedRef,
  setBusy,
  onError,
  errorMessage,
}: GuestStudioSignInParams) {
  const { t } = useI18n();
  const signInInFlightRef = useRef(false);
  const signInUnlockTimerRef = useRef<number | null>(null);
  const armedSignInRef = useRef<{ draftKey: string; returnTo: string } | null>(null);
  const isGuestRef = useRef(isGuest);
  isGuestRef.current = isGuest;

  const clearSignInUnlockTimer = useCallback(() => {
    if (signInUnlockTimerRef.current !== null) {
      window.clearTimeout(signInUnlockTimerRef.current);
      signInUnlockTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    clearSignInUnlockTimer();
    const armed = armedSignInRef.current;
    if (armed && isGuestRef.current && currentReturnToPath() !== armed.returnTo) {
      clearGuestStudioAutoSubmit(armed.draftKey);
    }
  }, [clearSignInUnlockTimer]);

  useEffect(() => {
    const armed = armedSignInRef.current;
    if (!isGuest && signInInFlightRef.current) {
      clearSignInUnlockTimer();
      signInInFlightRef.current = false;
      armedSignInRef.current = null;
      setBusy(false);
      return;
    }
    if (armed && isGuest && (!active || armed.draftKey !== draftKey)) {
      clearSignInUnlockTimer();
      clearGuestStudioAutoSubmit(armed.draftKey);
      armedSignInRef.current = null;
      signInInFlightRef.current = false;
      setBusy(false);
      return;
    }
    if (!isGuest || !draftKey || signInInFlightRef.current) return;
    clearGuestStudioAutoSubmit(draftKey);
  }, [active, isGuest, draftKey, clearSignInUnlockTimer, setBusy]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPageHide = () => {
      clearSignInUnlockTimer();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clearSignInUnlockTimer();
      signInInFlightRef.current = false;
      if (mountedRef.current) setBusy(false);
      if (isGuestRef.current) {
        const keyToClear = armedSignInRef.current?.draftKey ?? draftKey;
        if (keyToClear) clearGuestStudioAutoSubmit(keyToClear);
        armedSignInRef.current = null;
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [draftKey, clearSignInUnlockTimer, mountedRef, setBusy]);

  const runGuestSignIn = async (request: StartGuestStudioSignInRequest) => {
    if (signInInFlightRef.current) return;
    let prepare: ReturnType<typeof prepareGenerationResume> | undefined;
    if (request.draftKey) {
      savePersistedStudioDraft(request.draftKey, request.draft);
      if (request.shouldArm) {
        if (usesGenerationDialog() && (request.modality === 'image' || request.modality === 'audio')) {
          prepare = prepareGenerationResume(request.draftKey, request.armModelId, request.draft, request.preview);
        } else armGuestStudioAutoSubmit(request.draftKey, request.armModelId);
        armedSignInRef.current = { draftKey: request.draftKey, returnTo: currentReturnToPath() };
      } else {
        clearGuestStudioAutoSubmit(request.draftKey);
        armedSignInRef.current = null;
      }
    }
    let keepLocked = false;
    signInInFlightRef.current = true;
    setBusy(true);
    try {
      const start = prepare;
      const resume: typeof start = start && ((mode, account) => {
        const ticket = start(mode, account);
        if (ticket === false) onError(t('Could not save your draft. Keep this page open and try again.'));
        return ticket;
      });
      await startAccountLogin({
        hookId: request.hookId,
        entryId: request.entryId,
        studioId: request.studioId,
        modality: request.modality,
        workType: request.workType,
        onAuthCancel: () => {
          clearSignInUnlockTimer();
          armedSignInRef.current = null;
          signInInFlightRef.current = false;
          if (request.draftKey) clearGuestStudioAutoSubmit(request.draftKey);
          if (mountedRef.current) setBusy(false);
        },
      }, ...(resume ? [resume] as const : []));
      keepLocked = !resume && cloudWeb && !isDesktopApp();
      if (keepLocked && typeof window !== 'undefined') {
        clearSignInUnlockTimer();
        // Unlock the CTA if the user aborts a slow navigation (e.g. Esc) while keeping
        // auto-submit armed for legitimate redirects that simply take >8s.
        signInUnlockTimerRef.current = window.setTimeout(() => {
          signInUnlockTimerRef.current = null;
          signInInFlightRef.current = false;
          if (mountedRef.current) setBusy(false);
        }, 8000);
      }
    } catch {
      clearSignInUnlockTimer();
      armedSignInRef.current = null;
      if (request.draftKey) clearGuestStudioAutoSubmit(request.draftKey);
      if (mountedRef.current) onError(errorMessage);
    } finally {
      if (!keepLocked) {
        clearSignInUnlockTimer();
        signInInFlightRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  };

  return { signInInFlightRef, runGuestSignIn };
}

export function useGuestStudioAutoSubmit(params: {
  draftKey: string | undefined;
  ready: boolean;
  modelId: string | undefined;
  draft: AssetDraft;
  lowBalance: boolean;
  showBalance: () => void;
  mounted: MutableRefObject<boolean>;
  onSubmit: (autoRetry?: boolean, resumed?: GenerationClaim) => Promise<void>;
  view?: Pick<Parameters<typeof trackV2ElementViewed>[0], 'page' | 'scene'>;
  context: Parameters<typeof trackV2ElementViewed>[1];
  source: 'studio' | 'sound';
}) {
  const claim = useGenerationClaim();
  const latest = useRef({ ...params, claim });
  latest.current = { ...params, claim };
  const { draftKey, modelId, ready } = params;
  useEffect(() => {
    if (!draftKey || !ready || !modelId) return;
    const initial = latest.current;
    void consumeGenerationResume(draftKey, modelId, initial.draft, initial.lowBalance, resumed => {
      // A lock can resolve after the composer switched models, changed drafts or unmounted.
      const current = latest.current;
      if (!current.mounted.current || !current.ready || current.modelId !== modelId || current.draftKey !== draftKey) return;
      if (resumed && snapshot(current.draft) !== resumed.input) return;
      if (resumed && current.lowBalance) return current.showBalance();
      if (current.view) {
        trackV2ElementViewed({
          ...current.view, area: 'onboarding', element: 'handoff', hook_id: 'onboarding_signin',
        }, { ...current.context, viewKey: `guest_${current.source}_autosubmit:${draftKey}:${modelId}` });
      }
      void current.onSubmit(false, resumed);
    }, initial.showBalance, initial.claim);
  }, [draftKey, ready, modelId]);
  return claim;
}
