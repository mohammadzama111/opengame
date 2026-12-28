import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { GenerationJob } from '../../../shared/gateway';
import type { useAssetBrowser } from './AssetBrowser';
import { mergeAssetJobs } from './assetTasks';
import { useMediaJobReporter } from './mediaJobReporter';

export function generationBrowser(browser: ReturnType<typeof useAssetBrowser>, expanded?: GenerationJob) {
  const output = expanded?.libraryAssets?.[0];
  if (!output || !browser.data) return browser;
  const assets = browser.data.assets.filter(asset => asset.id !== output.assetId || asset.currentVersionId !== output.versionId);
  return { ...browser, data: { ...browser.data, assets } };
}

export function useDesktopJobReturn(
  active: boolean, knownJobs: RefObject<GenerationJob[]>, setJobs: (jobs: GenerationJob[]) => void, selectedId?: string,
) {
  const [jobTargets, setJobTargets] = useState<{ id: string; jobId: string }[]>([]);
  const [returned, setReturned] = useState<{ id: string }>();
  const returnedCard = useRef<HTMLDivElement>(null);
  const desktopUpdates = useMemo(() => ({
    targets: setJobTargets,
    snapshot(job: GenerationJob) {
      knownJobs.current = mergeAssetJobs(knownJobs.current, [job]);
      setJobs(knownJobs.current);
    },
  }), [knownJobs, setJobs]);
  const mediaReporter = useMediaJobReporter(active, knownJobs, desktopUpdates);
  const returnedJob = returned && selectedId === returned.id && jobTargets.some(item => item.id === returned.id)
    ? knownJobs.current.find(job => job.id === returned.id) : undefined;
  const expandedId = returnedJob?.id;
  useLayoutEffect(() => {
    if (!returned) return;
    if (!expandedId) { setReturned(undefined); return; }
    returnedCard.current?.focus({ preventScroll: true });
    returnedCard.current?.scrollIntoView({ block: 'nearest' });
  }, [returned, expandedId]);

  function targets(select: (id: string) => void) {
    return mediaReporter?.connected && jobTargets.map(({ id, jobId }) => (
      <span key={jobId} className="sr-only" data-od-job-id={jobId} tabIndex={-1} onFocus={() => {
        if (!mediaReporter.connected) return;
        select(id);
        setReturned({ id });
      }} />
    ));
  }

  const dismissReturn = useCallback(() => setReturned(undefined), []);
  return { mediaReporter, returnedJob, returnedCard, targets, dismissReturn };
}
