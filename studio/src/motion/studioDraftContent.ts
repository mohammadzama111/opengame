import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { GenerationJob } from '../../../shared/gateway';
import type { AssetDraft } from './AssetComposer';
import { readPersistedStudioDrafts } from './authRecoveryStore';
import { useUnsentContent } from './unsentContent';

function isUnsent(draft: AssetDraft) {
  return !draft?.submittedJobIds?.length && (
    (typeof draft?.prompt === 'string' && !!draft.prompt.trim())
    || (Array.isArray(draft?.references) && draft.references.length > 0)
  );
}

export function hasUnsentStudioDrafts(drafts: Map<string, AssetDraft>, libraryMounted: boolean) {
  for (const draft of drafts.values()) if (isUnsent(draft)) return true;
  // Match CreativeWorkspace restoration: the live draft wins, even when empty.
  return Object.entries(readPersistedStudioDrafts<AssetDraft>()).some(([key, draft]) =>
    !(libraryMounted && key === 'assets/create') && !drafts.has(key) && isUnsent(draft));
}

type Update = SetStateAction<AssetDraft>;

function sameContent(a: AssetDraft, b: AssetDraft) {
  return a.prompt === b.prompt && a.references === b.references;
}

const failed = (job: GenerationJob) => job.state === 'failed' || job.state === 'cancelled';

export function recordSubmission(setDraft: Dispatch<Update>, submitted: AssetDraft, job: GenerationJob) {
  if (failed(job)) return;
  setDraft(current => {
    // A late response must not mark a newer edit as sent. A batch shares one snapshot.
    if (!sameContent(current, submitted)) return current;
    const batch = current.submittedJobIds === submitted.submittedJobIds ? [] : current.submittedJobIds ?? [];
    return { ...current, submittedJobIds: [...batch, job.id] };
  });
}

export function useAssetDraftContent(draft: AssetDraft, setDraft: Dispatch<Update>, jobs: GenerationJob[], libraryOpen: boolean, uploading: boolean) {
  const referenceUploadPending = useRef(false);
  useUnsentContent(() => (uploading && referenceUploadPending.current) || (libraryOpen && isUnsent(draft)));
  const previous = useRef(draft);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = draft;
    const ids = draft.submittedJobIds;
    if (!Array.isArray(ids) || !ids.length) return;
    // Edits spread the current draft. A restored draft brings its own submission.
    const edited = last.submittedJobIds === ids && !sameContent(last, draft);
    const remaining = edited ? [] : ids.filter(id => !jobs.some(job => job.id === id && failed(job)));
    if (remaining.length !== ids.length) {
      setDraft(current => current === draft ? { ...current, submittedJobIds: remaining.length ? remaining : undefined } : current);
    }
  }, [draft, jobs, setDraft]);
  return referenceUploadPending;
}
