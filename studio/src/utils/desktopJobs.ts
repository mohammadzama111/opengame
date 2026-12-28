export type State = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export type Report = { jobId: string; state: State; seq: number; progress?: number };
type Bridge = { report(input: Report): Promise<{ ok: boolean; data?: null; error?: { retryable: boolean } }> };

export function desktopJobsBridge() {
  try {
    if (typeof window === 'undefined' || window.top !== window) return;
    const host = (window as Window & { odJobsV1?: Bridge }).odJobsV1;
    if (typeof host?.report === 'function') return host;
  } catch {
    // fail-open: A revoked desktop getter must leave the browser flow available.
    return undefined;
  }
}

// Scripted user previews must not share the editor's origin when it has a desktop bridge.
export function previewSandbox(url: string | null | undefined, permissions: string) {
  if (!desktopJobsBridge()) return permissions;
  const target = URL.parse(url || 'about:blank', window.location.href);
  if (target && /^https?:$/.test(target.protocol) && target.origin !== window.location.origin) return permissions;
  return permissions.split(' ').filter(token => token !== 'allow-same-origin').join(' ');
}

export function subscribeDesktopJobs(source: EventTarget, signal: 'ready' | 'reconcile', listener: () => void) {
  const event = signal === 'ready' ? 'od-jobs-v1-ready' : 'od-jobs-v1-reconcile';
  source.addEventListener(event, listener);
  return () => source.removeEventListener(event, listener);
}
