import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { SectionErrorBoundary } from '../../src/components/SectionErrorBoundary';
import { bindVitePreloadErrorReload, lazyWithChunkReload } from '../../src/utils/chunkReload';

bindVitePreloadErrorReload();
const Page = lazyWithChunkReload(() => import('fixture-view').then(module => ({ default: module.View })));
const root = createRoot(document.getElementById('root')!);
document.getElementById('open')!.onclick = () => {
  if (location.pathname.includes('cancel')) {
    window.addEventListener('beforeunload', event => { event.preventDefault(); event.returnValue = true; });
  }
  root.render(<SectionErrorBoundary><Suspense fallback="Loading"><Page /></Suspense></SectionErrorBoundary>);
};
