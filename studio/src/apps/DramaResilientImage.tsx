import { Button } from 'open-design-ui/button';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { RemixIcon } from '../icons/RemixIcons';

const AUTO_RETRY_DELAYS_MS = [800, 2200] as const;

function appendRetryParam(url: string, attempt: number): string {
  if (attempt <= 0) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}_retry=${attempt}`;
}

interface DramaResilientImageProps {
  readonly src: string;
  readonly alt: string;
  readonly className?: string;
  readonly compact?: boolean;
  readonly onClick?: () => void;
}

/**
 * Renders turnaround/preview images with bounded automatic backoff retry on transient
 * network/CDN interruptions and an explicit manual reload fallback instead of a stuck broken icon.
 */
export function DramaResilientImage({
  src,
  alt,
  className,
  compact = false,
  onClick,
}: DramaResilientImageProps) {
  const { t } = useI18n();
  const [state, setState] = useState<{
    readonly src: string;
    readonly autoAttempt: number;
    readonly manualAttempt: number;
    readonly waitingRetry: boolean;
    readonly failed: boolean;
  }>({
    src,
    autoAttempt: 0,
    manualAttempt: 0,
    waitingRetry: false,
    failed: false,
  });

  const active =
    state.src === src
      ? state
      : { src, autoAttempt: 0, manualAttempt: 0, waitingRetry: false, failed: false };

  useEffect(() => {
    if (!active.waitingRetry) return;
    const delayMs = AUTO_RETRY_DELAYS_MS[active.autoAttempt] ?? AUTO_RETRY_DELAYS_MS[AUTO_RETRY_DELAYS_MS.length - 1];
    const timer = window.setTimeout(() => {
      setState((prev) =>
        prev.src !== src
          ? prev
          : {
              ...prev,
              autoAttempt: prev.autoAttempt + 1,
              waitingRetry: false,
              failed: false,
            },
      );
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [active.waitingRetry, active.autoAttempt, src]);

  const effectiveAttempt = active.autoAttempt + active.manualAttempt;
  const resolvedSrc = appendRetryParam(src, effectiveAttempt);

  const handleError = () => {
    setState((prev) => {
      const current =
        prev.src === src
          ? prev
          : { src, autoAttempt: 0, manualAttempt: 0, waitingRetry: false, failed: false };
      if (current.autoAttempt < AUTO_RETRY_DELAYS_MS.length) {
        return { ...current, waitingRetry: true, failed: false };
      }
      return { ...current, waitingRetry: false, failed: true };
    });
  };

  const handleManualReload = () => {
    setState({
      src,
      autoAttempt: 0,
      manualAttempt: active.manualAttempt + 1,
      waitingRetry: false,
      failed: false,
    });
  };

  if (active.waitingRetry) {
    return compact ? (
      <span className="od-wa-thumb-fallback" aria-label={t('Reloading image...')}>
        <RemixIcon name="loader-4-line" size={14} className="od-wa-spin" />
      </span>
    ) : (
      <div className="od-wa-stage-empty od-wa-img-fallback" role="status">
        <RemixIcon name="loader-4-line" size={20} className="od-wa-spin" />
        <div className="od-wa-stage-empty-desc">{t('Reloading image...')}</div>
      </div>
    );
  }

  if (active.failed) {
    return compact ? (
      <span
        className="od-wa-thumb-fallback"
        title={t('Image failed to load')}
        aria-label={t('Image failed to load')}
      >
        <RemixIcon name="image-line" size={14} />
      </span>
    ) : (
      <div className="od-wa-stage-empty od-wa-img-fallback" role="alert">
        <RemixIcon name="image-line" size={22} />
        <div className="od-wa-stage-empty-desc">
          {t('Image failed to load. Check your network connection or reload.')}
        </div>
        <div className="od-wa-chip-wrap">
          <Button
            variant="secondary"
            size="sm"
            type="button"
            icon={<RemixIcon name="refresh-line" size={13} />}
            onClick={handleManualReload}
          >
            {t('Reload image')}
          </Button>
          <a
            href={resolvedSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="od-wa-dl-link"
          >
            <RemixIcon name="external-link-line" size={13} />
            <span>{t('Open image')}</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <img
      key={resolvedSrc}
      src={resolvedSrc}
      alt={alt}
      className={className}
      onClick={onClick}
      onError={handleError}
    />
  );
}
