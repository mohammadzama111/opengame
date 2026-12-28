import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { GenerationJob } from '../../../shared/gateway';
import type { useAssetBrowser } from './AssetBrowser';
import { useI18n } from '../i18n/I18n';
import { mergeAssetJobs } from './assetTasks';
import { useMediaJobReporter } from './mediaJobReporter';

export function generationBrowser(browser: ReturnType<typeof useAssetBrowser>, expanded?: GenerationJob) {
  const output = expanded?.libraryAssets?.[0];
  if (!output || !browser.data) return browser;
  const assets = browser.data.assets.filter(asset => asset.id !== output.assetId || asset.currentVersionId !== output.versionId);
  return { ...browser, data: { ...browser.data, assets } };
}

function editing(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, [role="textbox"], [contenteditable="true"]'));
}

export function useDesktopJobReturn(
  active: boolean, knownJobs: RefObject<GenerationJob[]>, applyJobs: (jobs: GenerationJob[]) => void,
  selectedId: string | undefined, onInfo: (message: string) => void,
) {
  const { t } = useI18n();
  const unavailable = useRef(() => {});
  unavailable.current = () => onInfo(t('Task status unavailable'));
  const lookup = useRef<AbortController | undefined>(undefined);
  const [jobTargets, setJobTargets] = useState<{ id: string; jobId: string }[]>([]);
  const [returned, setReturned] = useState<{ id: string }>();
  const returnedCard = useRef<HTMLDivElement>(null);
  const desktopUpdates = useMemo(() => ({
    targets: setJobTargets,
    unavailable: () => unavailable.current(),
    removed: (id: string) => applyJobs(knownJobs.current.filter(job => job.id !== id)),
    snapshot(job: GenerationJob) {
      applyJobs(mergeAssetJobs(knownJobs.current, [job]));
    },
  }), [knownJobs, applyJobs]);
  const mediaReporter = useMediaJobReporter(active, knownJobs, desktopUpdates);
  useLayoutEffect(() => () => lookup.current?.abort(), [mediaReporter]);
  const returnedJob = returned && selectedId === returned.id && jobTargets.some(item => item.id === returned.id)
    ? knownJobs.current.find(job => job.id === returned.id) : undefined;
  const expandedId = returnedJob?.id;
  useLayoutEffect(() => {
    if (!returned) return;
    if (!expandedId) { setReturned(undefined); return; }
    const card = returnedCard.current;
    if (!card) return;
    card.scrollIntoView({ block: 'nearest' });
    const editor = document.activeElement;
    if (!editing(editor)) {
      card.focus({ preventScroll: true });
      return;
    }
    let cancelled = false;
    const resume = () => queueMicrotask(() => {
      if (!cancelled && card.isConnected && document.activeElement === document.body) card.focus({ preventScroll: true });
    });
    editor.addEventListener('blur', resume, { once: true });
    return () => { cancelled = true; editor.removeEventListener('blur', resume); };
  }, [returned, expandedId]);

  const dismissReturn = useCallback(() => {
    lookup.current?.abort();
    setReturned(undefined);
  }, []);

  function targets(select: (id: string) => void) {
    return mediaReporter?.connected && jobTargets.map(({ id, jobId }) => (
      <span key={jobId} className="sr-only" data-od-job-id={jobId} tabIndex={-1} onFocus={event => {
        if (!mediaReporter.connected) return;
        if (editing(event.relatedTarget)) event.relatedTarget.focus({ preventScroll: true });
        select(id);
        const request = new AbortController();
        lookup.current = request;
        void mediaReporter.resolveTarget(id, request.signal)?.then(found => {
          if (found && !request.signal.aborted && mediaReporter.connected) setReturned({ id });
        });
      }} />
    ));
  }

  return { mediaReporter, returnedJob, returnedCard, targets, dismissReturn };
}
