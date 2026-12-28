import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button } from 'open-design-ui/button';
import { assetMediaUrl, assetThumbnailUrl, LARGE_GALLERY_THUMBNAIL_SPEC } from '../../../shared/asset-library';
import type { WorkflowAppRunRecord, WorkflowAppTurnaroundVersion } from '../../../shared/workflow-apps';
import { useI18n } from '../i18n/I18n';
import { publicUrl } from '../utils/publicBase';

type Sheet = Pick<WorkflowAppTurnaroundVersion, 'assetId' | 'versionId' | 'url'>;
type Run = Pick<WorkflowAppRunRecord, 'runId' | 'state' | 'status'>;
type View = 'preview' | 'queue';
type ReviewStatus = 'preview-error' | 'queue-error' | 'preview-ready';

const ImageReview = createContext<{
  batchBlocked: boolean;
  blocked: (run: Run) => boolean;
  report: (key: string, view: View, failed: boolean) => void;
}>({ batchBlocked: false, blocked: () => false, report: () => {} });

export const useImageReview = () => useContext(ImageReview);

function reviewKey(run: Run) {
  return run.runId + ':' + run.state.turnaround?.version;
}

export function TurnaroundReview({ runs, children }: { runs: readonly Run[]; children: ReactNode }) {
  const [reviews, setReviews] = useState<ReadonlyMap<string, ReviewStatus>>(new Map());
  const blocked = (run: Run) => {
    const status = reviews.get(reviewKey(run));
    return !sheetUrl(run.state.turnaround) || status === 'queue-error' || status === 'preview-error';
  };
  const batchBlocked = runs.some(run => run.status === 'awaiting_confirmation' && blocked(run));
  const report = (key: string, view: View, failed: boolean) => {
    setReviews(previous => {
      const status = previous.get(key);
      // A late thumbnail result must never override the full preview shown for approval.
      if (view === 'queue' && (status === 'preview-error' || status === 'preview-ready')) return previous;
      const result = view === 'preview' ? (failed ? 'preview-error' : 'preview-ready') : (failed ? 'queue-error' : undefined);
      if (status === result) return previous;
      const next = new Map(previous);
      if (result) next.set(key, result);
      else next.delete(key);
      return next;
    });
  };
  return <ImageReview.Provider value={{ batchBlocked, blocked, report }}>{children}</ImageReview.Provider>;
}

function sheetUrl(sheet?: Sheet): string | undefined {
  if (sheet?.assetId && sheet.versionId) return assetMediaUrl(sheet.assetId, sheet.versionId);
  return sheet?.url;
}

interface TurnaroundImageProps {
  run: Run;
  sheet?: Sheet;
  version?: number;
  label?: string;
  onZoom?: (url: string) => void;
}

export function TurnaroundImage({ run, sheet, version, label, onZoom }: TurnaroundImageProps) {
  const original = sheetUrl(sheet);
  const preview = sheet?.assetId && sheet.versionId
    ? assetThumbnailUrl(sheet.assetId, sheet.versionId, onZoom ? LARGE_GALLERY_THUMBNAIL_SPEC : undefined)
    : undefined;
  const sources = onZoom ? [original, preview] : [preview, original];
  const key = reviewKey(run);
  const reviewing = run.status === 'awaiting_confirmation' &&
    (version === undefined || version === run.state.turnaround?.version);
  return (
    <SheetImage
      key={JSON.stringify([key, version, original])}
      review={reviewing ? key : undefined}
      urls={sources.filter((url): url is string => Boolean(url)).map(url => publicUrl(url))}
      label={label}
      onZoom={onZoom}
    />
  );
}

function SheetImage({ review, urls, label, onZoom }: {
  review?: string; urls: string[]; label?: string; onZoom?: (url: string) => void;
}) {
  const { t } = useI18n();
  const { report } = useImageReview();
  const [attempt, setAttempt] = useState(0);
  const src = urls[attempt];
  if (!src) {
    if (!onZoom) return <span className="od-wa-mono" title={urls.length ? t('Preview unavailable') : undefined}>9:16</span>;
    return (
      <div className="od-wa-stage-empty" role="status">
        <span>{t('Preview unavailable')}</span>
        {urls.length > 0 && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setAttempt(0)}>
            {t('Retry preview')}
          </Button>
        )}
      </div>
    );
  }
  return (
    <img
      key={src}
      src={src}
      className={onZoom ? 'od-wa-cast-img' : undefined}
      alt={onZoom ? label ?? t('Character turnaround') : ''}
      loading={onZoom ? 'eager' : 'lazy'}
      onClick={onZoom && (() => onZoom(src))}
      onLoad={() => { if (review) report(review, onZoom ? 'preview' : 'queue', false); }}
      onError={() => {
        if (review && (onZoom || !urls[attempt + 1])) report(review, onZoom ? 'preview' : 'queue', true);
        setAttempt(attempt + 1);
      }}
    />
  );
}
