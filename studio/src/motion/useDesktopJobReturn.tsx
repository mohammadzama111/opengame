import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { GenerationJob } from '../../../shared/gateway';
import { mergeAssetJobs } from './assetTasks';
import { useMediaJobReporter } from './mediaJobReporter';

export function useDesktopJobReturn(
  active: boolean, knownJobs: RefObject<GenerationJob[]>, setJobs: (jobs: GenerationJob[]) => void,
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
  const returnedJob = returned && jobTargets.some(item => item.id === returned.id)
    ? knownJobs.current.find(job => job.id === returned.id) : undefined;
  useLayoutEffect(() => {
    if (!returned) return;
    returnedCard.current?.focus({ preventScroll: true });
    returnedCard.current?.scrollIntoView({ block: 'nearest' });
  }, [returned]);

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
