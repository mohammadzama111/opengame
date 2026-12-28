import { useSyncExternalStore, type ComponentPropsWithRef } from 'react';
import { desktopJobsBridge, previewSandbox, subscribeDesktopJobs } from '../utils/desktopJobs';

function subscribe(listener: () => void) {
  return subscribeDesktopJobs(window, 'ready', listener);
}

function connected() {
  return Boolean(desktopJobsBridge());
}

export function useDesktopPreviewIsolation() {
  return useSyncExternalStore(subscribe, connected, connected);
}

export function DesktopPreviewFrame({ sandbox, ...props }: ComponentPropsWithRef<'iframe'> & { sandbox: string }) {
  const desktop = useDesktopPreviewIsolation();
  const permissions = desktop ? previewSandbox(props.srcDoc ? null : props.src, sandbox) : sandbox;
  // A new browsing context is required for a stricter sandbox to take effect.
  return <iframe key={permissions} {...props} sandbox={permissions} />;
}
