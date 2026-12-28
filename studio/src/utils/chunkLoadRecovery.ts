import { chunkFailureCategory, isViteCssPreload } from '../../../packages/observability/chunk-failure.ts';

const RELOAD_STORAGE_KEY = 'openmotion.chunk-reload';
const RELOAD_COOLDOWN_MS = 15_000;
export const RELOAD_GRACE_MS = 3_000;

// WebKit cancels pending imports while the old document can still interrupt navigation.
let handoff: { release: () => void; retry?: () => void; after: Array<() => void> } | undefined;

export function beginLegacyHandoff(onStart?: () => () => void): () => void {
  if (handoff) return handoff.release;
  const onRelease = onStart?.();
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted) release();
  };
  const release = () => {
    if (handoff?.release !== release) return;
    window.clearTimeout(timer);
    window.removeEventListener('pageshow', onShow);
    const pending = handoff;
    handoff = undefined;
    onRelease?.();
    pending.retry?.();
    for (const resume of pending.after) resume();
  };
  const timer = window.setTimeout(release, 30000);
  window.addEventListener('pageshow', onShow);
  handoff = { release, after: [] };
  return release;
}

export function afterLegacyHandoff(onFailure: () => void): void {
  if (handoff) handoff.after.push(onFailure);
  else onFailure();
}

export function isChunkLoadError(error: unknown, mode: 'any' | 'native' = 'any'): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current !== undefined && current !== null && !seen.has(current)) {
    seen.add(current);
    const message = current instanceof Error ? current.message : current;
    // Only the Vite event may initiate recovery for its CSS preload error.
    if (chunkFailureCategory(message) && !(mode === 'native' && isViteCssPreload(message))) return true;
    current = current instanceof Error ? (current as Error & { cause?: unknown }).cause : undefined;
  }
  return false;
}

export type ReloadDeps = {
  href?: string;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  reload?: () => void;
};

/**
 * Triggers a single full-page reload when a lazily loaded JS/CSS chunk goes stale
 * after Studio is rebuilt or upgraded while a tab is still open.
 * Returns true if a reload was initiated or deferred; false if one was already attempted
 * recently for the same URL (preventing reload loops when offline).
 */
export function attemptChunkReload(deps: ReloadDeps = {}, onReloadInitiated?: () => void): boolean {
  if (globalThis.navigator?.onLine === false || (typeof window === 'undefined' && !deps.reload)) return false;
  const href = deps.href ?? window.location.href;
  const now = (deps.now ?? Date.now)();
  const reload = deps.reload ?? (() => window.location.reload());

  let storage: Pick<Storage, 'getItem' | 'setItem'> | null = null;
  if ('storage' in deps) {
    storage = deps.storage ?? null;
  } else {
    try {
      storage = window.sessionStorage;
    } catch {
      // A failed storage getter cannot guarantee a bounded reload.
      return false;
    }
  }

  if (!storage) return false;
  try {
    const raw = storage.getItem(RELOAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { href?: unknown; at?: unknown };
      if (
        parsed.href === href &&
        typeof parsed.at === 'number' &&
        now - parsed.at >= 0 &&
        now - parsed.at < RELOAD_COOLDOWN_MS
      ) {
        return false;
      }
    }
    // Preserve the cooldown for the destination. Only retry if this document survives.
    if (handoff) {
      handoff.retry ??= () => attemptChunkReload(deps, onReloadInitiated);
      return true;
    }
    storage.setItem(RELOAD_STORAGE_KEY, JSON.stringify({ href, at: now }));
  } catch {
    // If sessionStorage is blocked, avoid an unguarded infinite reload loop.
    return false;
  }

  try {
    reload();
  } catch {
    // fail-open: retain the original failure for manual recovery if navigation is blocked.
    return false;
  }
  onReloadInitiated?.();
  return true;
}

let warming = 0;
const warmFailures = new WeakSet<object>();

/** A speculative import may fail when an editor tab outlives a release. Leave the
 * current editor alone; lazyWithChunkReload recovers if the feature is actually opened. */
export async function warmModule(load: () => Promise<unknown>): Promise<void> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  warming++;
  try {
    await load();
  } catch (error) {
    if (error && typeof error === "object") warmFailures.add(error);
  } finally {
    warming--;
  }
}

const reloadingImports = new WeakSet<object>();

export function isImportReloading(error: unknown): boolean {
  return !!error && typeof error === 'object' && reloadingImports.has(error);
}

export function bindVitePreloadErrorReload(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  deps?: ReloadDeps,
  onReloadInitiated?: () => void,
): () => void {
  const reload = () => attemptChunkReload(deps, onReloadInitiated);
  const onPreloadError = (event: Event) => {
    const error = (event as Event & { payload?: unknown }).payload;
    // Vite checks CSS before calling baseModule. Only cancel this specific
    // failure so the script can still run, even when a reload is unavailable.
    if (error instanceof Error && isViteCssPreload(error.message)) {
      event.preventDefault();
      // A cancelled CSS event does not reject the warm promise, so the
      // rejected-import check below cannot prove this is a required load.
      // Avoid refreshing a live editor for a speculative stylesheet.
      if (!warming) reload();
      return;
    }
    if (warming && error && typeof error === "object") {
      // Vite emits this before rejecting import(). Let the caller identify the
      // actual rejection, even if another, required import failed concurrently.
      setTimeout(() => { if (!warmFailures.has(error)) reload(); }, 0);
      return;
    }
    if (!reload()) return;
    // Cancelling Vite's event turns a rejected import into a fulfilled undefined.
    // Preserve the rejection through named-export adapters and let the lazy
    // component suspend for the reload already started by this listener.
    if (error && typeof error === 'object') reloadingImports.add(error);
  };
  target.addEventListener('vite:preloadError', onPreloadError);
  return () => target.removeEventListener('vite:preloadError', onPreloadError);
}
