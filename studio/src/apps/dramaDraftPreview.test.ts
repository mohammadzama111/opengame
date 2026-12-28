import { expect, it } from 'vitest';
import type { Model } from '../../../shared/gateway';
import { DRAMA_AD_MODEL_PRESETS } from '../../../shared/workflow-apps';
import {
  analyzeDraft, estimateDraftBatch, mediaStageLabel, pickPreferredCatalogModel, PREFERRED_VIDEO_MODEL_IDS,
} from './dramaAdHelpers';
import { incompatibleDramaClip } from '../../../shared/drama-ad-video';
import { maxDramaClipSeconds } from '../../../shared/drama-ad-video-options';

const short: Model = {
  id: 'opendesign:magi-2', modelId: 'magi-2', label: 'Magi 2', provider: 'opendesign',
  source: 'live', modality: 'video', mode: 'text-to-video', maxInputImages: 4, nativeOptions: { durations: [4, 5] },
};
const long: Model = {
  ...short, id: 'opendesign:seedance', modelId: 'doubao-seedance-2-6-261215', label: 'Seedance 2.6',
  nativeOptions: { durations: [4, 5, 6, 7, 8, 9, 10] },
};

it('keeps the six original scenes and their timing when a short model cannot render them', () => {
  const seconds = [9, 9, 8, 9, 10, 10];
  const script = seconds.map((sec, i) =>
    '(' + (i + 1) + ') ' + sec + 's\n店主（画外）：拿起这只杯子，看看背面的花纹。\n客人：我看到了。',
  ).join('\n');
  const draft = analyzeDraft({ id: 'draft', title: '杯子', script, selected: true });
  const { shots } = draft.plan;
  const pick = (id: string | null) => pickPreferredCatalogModel([short, long], [], PREFERRED_VIDEO_MODEL_IDS, id, shots);
  expect(pick(null)).toBe(long);
  expect(incompatibleDramaClip(pick(short.id), shots)).toBe(9);
  expect(shots.map(clip => clip.durationSec)).toEqual(seconds);
  expect(shots.every(clip => clip.lines[0].offscreen && !clip.lines[1].offscreen)).toBe(true);
  expect(draft.sec).toBe(55);
  const preset = DRAMA_AD_MODEL_PRESETS.find(p => p.modelId === long.modelId)!;
  expect(estimateDraftBatch(preset, [shots.length], 'auto').totalUsd).toBeCloseTo(preset.castUsd + 6 * preset.shotUsd);
});

it('adapts untimed drafts to a 5s tier/model duration cap and formats concurrency queue stages distinctly', () => {
  expect(maxDramaClipSeconds(short, true)).toBe(5);
  expect(maxDramaClipSeconds(long, true)).toBe(10);
  const script = [
    '年夜饭桌上，朋友聚会2女1男，3人一起举杯：新年快乐！',
    '短发妹妹说：春晚播完了，咱们看会儿短剧啊，最近仙侠剧特别火！',
    '长发姐姐说：别提了，我入坑了好几部短剧都断更了，等更新太煎熬。',
    '男生说：是啊，看不到大结局可太难受了！',
    '短发妹妹说：那你们用番茄免费小说，好多热门短剧都是从这里改编的，想看大结局直接找原著就行！',
  ].join('\n');
  const draft = analyzeDraft({ id: 'draft5', title: '年夜饭', script, selected: true }, 6, undefined, maxDramaClipSeconds(short, true));
  expect(draft.plan.roles).toEqual(['短发妹妹', '长发姐姐', '男生']);
  expect(draft.plan.shots.length).toBeGreaterThanOrEqual(4);
  expect(draft.plan.shots.every(clip => clip.durationSec <= 5)).toBe(true);
  expect(incompatibleDramaClip(short, draft.plan.shots)).toBeUndefined();

  const identity = (key: string) => key;
  expect(mediaStageLabel('queued_concurrency', 'video', identity)).toBe('Queued · waiting for concurrency slot...');
  expect(mediaStageLabel('queued_busy', 'video', identity)).toBe('Cloud busy · retrying automatically...');
  expect(mediaStageLabel('queued', 'video', identity)).toBe('Queued in cloud...');
});
