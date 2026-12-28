import { createElement, lazy, type ComponentProps, type ComponentType } from 'react';
import {
  afterLegacyHandoff, attemptChunkReload, isChunkLoadError, isImportReloading, RELOAD_GRACE_MS, type ReloadDeps,
} from './chunkLoadRecovery';
export { attemptChunkReload, bindVitePreloadErrorReload, isChunkLoadError } from './chunkLoadRecovery';

type LazyOptions = ReloadDeps & {
  /** Previously unwrapped imports must not gain a second, native reload path. */
  viteOnly?: boolean;
};

async function recoverImport(error: unknown, options?: LazyOptions): Promise<never> {
  if (isImportReloading(error) || (!options?.viteOnly && isChunkLoadError(error, 'native') && attemptChunkReload(options))) {
    // Navigation may be cancelled, or the deferred reload may lose access to
    // storage. Give it time to commit, then let the boundary offer a retry.
    await new Promise<void>(resolve => afterLegacyHandoff(() => setTimeout(resolve, RELOAD_GRACE_MS)));
  }
  throw error instanceof Error ? error : new Error('Module import failed');
}

const failedImports = new WeakMap<Error, Set<() => void>>();

/** React.lazy caches a rejection. Retire it only after a boundary commits,
 * so a manual retry can import again without looping during React's own retries. */
export function resetFailedImport(error: unknown): void {
  if (!(error instanceof Error)) return;
  const resets = failedImports.get(error);
  if (!resets) return;
  failedImports.delete(error);
  for (const reset of resets) reset();
}

function retryableLazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  const create = () => lazy(() => load().catch((error: Error) => {
    const resets = failedImports.get(error) ?? new Set();
    resets.add(() => { View = create(); });
    failedImports.set(error, resets);
    throw error;
  }));
  let View = create();
  return (props: ComponentProps<T>) => createElement(View, props);
}

export function lazyWithChunkReload<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options?: LazyOptions,
) {
  return retryableLazy(() => importer().catch(error => recoverImport(error, options)));
}

export type PreloadableLazyComponent<T extends ComponentType<any>> = ComponentType<ComponentProps<T>> & {
  preload: () => Promise<{ default: T }>;
};

export function preloadableLazyWithChunkReload<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  deps?: ReloadDeps,
): PreloadableLazyComponent<T> {
  let loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;

  const load = () => {
    if (loaded) return Promise.resolve({ default: loaded });
    if (!pending) {
      pending = importer()
        .then(mod => {
          loaded = mod.default;
          return mod;
        })
        .catch(error => recoverImport(error, deps))
        .finally(() => { pending = null; });
    }
    return pending;
  };

  const Lazy = retryableLazy(load);
  const Preloadable = ((props: ComponentProps<T>) =>
    loaded
      ? createElement(loaded, props)
      : createElement(Lazy, props)) as PreloadableLazyComponent<T>;
  Preloadable.preload = load;
  return Preloadable;
}
