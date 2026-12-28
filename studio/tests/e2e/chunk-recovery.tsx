import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { SectionErrorBoundary } from '../../src/components/SectionErrorBoundary';
import { warmModule } from '../../src/utils/chunkLoadRecovery';
import { bindVitePreloadErrorReload, lazyWithChunkReload } from '../../src/utils/chunkReload';

bindVitePreloadErrorReload();
const Page = lazyWithChunkReload(() => import('fixture-view').then(module => ({ default: module.View })));
const root = createRoot(document.getElementById('root')!);
document.getElementById('open')!.onclick = () => {
  if (location.pathname.includes('cancel')) {
    window.addEventListener('beforeunload', event => { event.preventDefault(); event.returnValue = true; });
  }
  if (location.pathname.includes('concurrent')) {
    void warmModule(() => new Promise(resolve => setTimeout(resolve, 5000)));
  }
  root.render(<SectionErrorBoundary><Suspense fallback="Loading"><Page /></Suspense></SectionErrorBoundary>);
};
