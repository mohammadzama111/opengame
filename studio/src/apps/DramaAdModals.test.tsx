// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { WorkflowAppRunRecord } from '../../../shared/workflow-apps';
import { I18nProvider } from '../i18n/I18n';
import { DramaAdModals } from './DramaAdModals';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('clones only user-entered variations and never reuses them for another script', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const submit = vi.fn();
  const now = new Date().toISOString();
  const render = async (runId: string) => {
    const run: WorkflowAppRunRecord = {
      appSlug: 'drama-ad', batchId: 'batch', runId, workspaceId: 'workspace', userId: 'me',
      mode: 'auto', title: 'Sample', status: 'succeeded', currentStep: 'completed',
      input: { title: 'Sample' }, errorMessage: null, creditsCharged: 0,
      createdAt: now, updatedAt: now, createdAtMs: 0, updatedAtMs: 0,
      state: { steps: [], traces: [], outputs: {} },
    };
    await act(async () => root.render(
      <I18nProvider>
        <DramaAdModals
          activeSlug="drama-ad" selectedRun={run} selectedRunPreset={undefined}
          selectedShotCounts={[]} concurrencyLimit={1} pricingRows={[]}
          cloneModalOpen cloneCount={3} onCloneModalOpenChange={vi.fn()} onCloneCountChange={vi.fn()}
          onSubmitCloneVariants={submit} exportModalOpen={false} exportIncludes={[]}
          onExportModalOpenChange={vi.fn()} onToggleExportInclude={vi.fn()}
          pricingModalOpen={false} onPricingModalOpenChange={vi.fn()} lightboxUrl={null} onCloseLightbox={vi.fn()}
        />
      </I18nProvider>,
    ));
    return document.querySelector<HTMLFormElement>('form[aria-label="Clone variants"]')!;
  };

  try {
    const form = await render('a');
    const scenes = form.querySelector('textarea[name="scenes"]') as HTMLTextAreaElement;
    const personas = form.querySelector('textarea[name="personas"]') as HTMLTextAreaElement;
    expect([scenes.value, personas.value]).toEqual(['', '']);
    scenes.value = '  机场，傍晚  \n   \n Two rooms, one window ';
    personas.value = '  低声交谈  ';
    await act(async () => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(submit).toHaveBeenLastCalledWith({
      count: 3, mode: 'auto', scenes: ['机场，傍晚', 'Two rooms, one window'], personas: ['低声交谈'],
    });

    const other = await render('b');
    await act(async () => other.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(submit).toHaveBeenLastCalledWith({ count: 3, mode: 'auto', scenes: [], personas: [] });
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
