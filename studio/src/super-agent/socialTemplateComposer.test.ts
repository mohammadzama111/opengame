import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyPreservedDraftSeed } from './socialTemplateComposer';

function makeParams(overrides: Partial<Parameters<typeof applyPreservedDraftSeed>[0]> = {}) {
  return {
    addition: 'make it social',
    existingText: 'existing prompt',
    hasSocialAttachment: false,
    hiddenInstructions: 'old hidden instruction',
    contextTags: undefined,
    setText: vi.fn(),
    setSegments: vi.fn(),
    setInlineMentions: vi.fn(),
    clearInlineKeys: vi.fn(),
    setPlainText: vi.fn(),
    setPendingHidden: vi.fn(),
    setPendingTags: vi.fn(),
    scrollTop: vi.fn(),
    focusComposer: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('applyPreservedDraftSeed', () => {
  it('sets trimmed hidden instructions when no social attachment is active', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    const params = makeParams({ hiddenInstructions: '  keep this hidden  ' });
    applyPreservedDraftSeed(params);
    expect(params.setPendingHidden).toHaveBeenCalledWith('keep this hidden');
  });

  it('clears pending hidden instructions when a social attachment is active', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    const params = makeParams({ hasSocialAttachment: true, hiddenInstructions: 'stale social directive' });
    applyPreservedDraftSeed(params);
    expect(params.setPendingHidden).toHaveBeenCalledWith(undefined);
  });
});
