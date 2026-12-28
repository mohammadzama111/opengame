// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_WORKFLOW_APPS,
  DRAMA_AD_MODEL_PRESETS,
  workflowAppsApiPath,
  workflowAssetContentPath,
  type WorkflowAppRunRecord,
} from '../../../shared/workflow-apps';
import { I18nProvider } from '../i18n/I18n';
import { invalidateGatewayCache } from '../motion/gatewayClient';
import { WorkflowAppPage } from './WorkflowAppPage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function makeRun(overrides: Partial<WorkflowAppRunRecord> = {}): WorkflowAppRunRecord {
  const now = new Date().toISOString();
  return {
    runId: 'run_ui_001',
    batchId: 'batch_ui_01',
    appSlug: 'drama-ad',
    workspaceId: 'ws-1',
    userId: 'user-1',
    title: 'New Year Reunion',
    mode: 'confirm_turnaround',
    status: 'awaiting_confirmation',
    currentStep: 'confirm_turnaround',
    input: { title: 'New Year Reunion', script: 'A: Hi\nB: Hey', modelPresetId: 'seedance25' },
    state: {
      steps: [
        { id: 'plan', label: 'Script breakdown & storyboard', kind: 'llm', status: 'succeeded' },
        { id: 'turnaround', label: 'Character turnaround sheet', kind: 'image', status: 'succeeded' },
        { id: 'confirm_turnaround', label: 'Confirm turnaround sheet', kind: 'checkpoint', status: 'awaiting_confirmation' },
      ],
      shots: [
        { index: 1, slot: 'shot_01', label: 'Clip 01', durationSec: 5, dialogue: 'Hi', visualPrompt: 'Scene', version: 1, status: 'pending' },
        { index: 2, slot: 'shot_02', label: 'Clip 02', durationSec: 5, dialogue: 'Hey', visualPrompt: 'Scene', version: 1, status: 'pending' },
      ],
      turnaround: {
        version: 1,
        prompt: '3:2 sheet',
        status: 'succeeded',
        url: workflowAssetContentPath('a1', 'v1'),
        versions: [{ version: 1, prompt: '3:2 sheet', url: workflowAssetContentPath('a1', 'v1'), createdAt: now }],
      },
      outputs: {},
      traces: [],
    },
    errorMessage: null,
    creditsCharged: 0,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function button(label: string, scope: ParentNode = container): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll('button')).find((el) => el.textContent?.includes(label));
  if (!found) throw new Error(`Button "${label}" not found`);
  return found;
}

async function mountWithRuns(runs: WorkflowAppRunRecord[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === workflowAppsApiPath('')) return Response.json({ apps: BUILTIN_WORKFLOW_APPS });
      if (url.includes('/bootstrap')) {
        return Response.json({
          app: BUILTIN_WORKFLOW_APPS[0],
          userId: 'user-1',
          workspaceId: 'ws-1',
          concurrencyLimit: 3,
          activeRuns: runs.filter((r) => r.status === 'running').length,
          todayCompleted: 0,
          modelPresets: DRAMA_AD_MODEL_PRESETS,
        });
      }
      if (url.includes('/runs')) return Response.json({ runs });
      return Response.json({ ok: true });
    }),
  );

  await act(async () => {
    root.render(
      <I18nProvider>
        <WorkflowAppPage slug="drama-ad" />
      </I18nProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  invalidateGatewayCache();
  vi.restoreAllMocks();
});

describe('DramaTurnaroundTab resilience & concurrency queue UX', () => {
  it('auto-retries broken turnaround images, offers manual reload fallback, and renders confirmation bar above the fold', async () => {
    vi.useFakeTimers();
    const run = makeRun();
    await mountWithRuns([run]);
    await act(async () => button('24h Queue').click());
    const queue = container.querySelector('section[aria-label="24h Production Queue"]')!;
    await act(async () => button(run.title, queue).click());

    const stage = container.querySelector('section[aria-label="Stage & Delivery"]')!;
    const confirmBar = stage.querySelector('.od-wa-confirm-bar');
    expect(confirmBar).not.toBeNull();
    expect(confirmBar?.textContent).toContain('Turnaround ready — confirm to start video generation');
    expect(confirmBar?.textContent).toContain('Confirm & render');

    const findImg = () => stage.querySelector<HTMLImageElement>('img.od-wa-cast-img');
    expect(findImg()?.getAttribute('src')).toBe(workflowAssetContentPath('a1', 'v1'));
    await act(async () => { findImg()!.dispatchEvent(new Event('error')); });
    expect(stage.textContent).toContain('Reloading image...');
    await act(async () => { vi.advanceTimersByTime(900); });
    expect(findImg()?.getAttribute('src')).toBe(`${workflowAssetContentPath('a1', 'v1')}?_retry=1`);
    await act(async () => { findImg()!.dispatchEvent(new Event('error')); });
    await act(async () => { vi.advanceTimersByTime(2300); });
    expect(findImg()?.getAttribute('src')).toBe(`${workflowAssetContentPath('a1', 'v1')}?_retry=2`);
    await act(async () => { findImg()!.dispatchEvent(new Event('error')); });
    expect(stage.textContent).toContain('Image failed to load. Check your network connection or reload.');
    await act(async () => button('Reload image', stage).click());
    expect(findImg()?.getAttribute('src')).toBe(`${workflowAssetContentPath('a1', 'v1')}?_retry=1`);
  });

  it('shows a dedicated concurrency queue label and banner when clips wait for a concurrency slot', async () => {
    const base = makeRun();
    const running = makeRun({
      status: 'running',
      currentStep: 'shots',
      state: {
        ...base.state,
        shots: [
          { ...base.state.shots![0], status: 'running', stage: 'generating', progress: 45 },
          { ...base.state.shots![1], status: 'running', stage: 'queued_concurrency', progress: 0 },
        ],
      },
    });
    await mountWithRuns([running]);
    await act(async () => button('24h Queue').click());
    const queue = container.querySelector('section[aria-label="24h Production Queue"]')!;
    await act(async () => button(running.title, queue).click());

    const stage = container.querySelector('section[aria-label="Stage & Delivery"]')!;
    expect(stage.textContent).toContain('Queued · waiting for concurrency slot...');
    expect(stage.textContent).toContain('Waiting for an available concurrency slot');
  });
});
