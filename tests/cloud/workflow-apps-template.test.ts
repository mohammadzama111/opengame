import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { commerceSchedule, commerceSampleScript } from '../../shared/drama-ad-template.ts';
import { compileDramaAdVideoPrompt, verifyDramaSourceTimeline } from '../../src/services/workflow-app-drama-director.ts';
import { commercePlanner } from '../../src/services/workflow-app-drama-template.ts';
import { buildDramaAdTurnaroundPrompt, DEFAULT_DRAMA_AD_CONFIG as config } from '../../src/services/workflow-app-runner-helpers.ts';

const script = '(1) 8s\n店主：这是我原来用的。\n客人：换这只试试！\n(2) 5s\n店主（画外）：看，水滴落在桌上。';
const output = {
  title: '换杯', characters: ['店主', '客人'], cast: '店主与客人三视图和两个杯子。',
  continuity: '店主站在客人左侧。窗边的榆木桌，右侧自然光。',
  keywords: ['水滴', '赠品'], shots: [
    { name: '换杯', camera: '0–4秒 店主放下旧杯。4–8秒 客人把新杯递过来，杯底轻响。' },
    { name: '水滴', camera: '0–2秒 同一张榆木桌上的手指近景。2–5秒 侧逆光，水滴沿着杯壁落到桌面，滴答声。' },
  ],
};

async function prepare(source: string, adaptationNote?: string) {
  return commercePlanner({
    title: '测试', requestId: 'test', config, script: source, adaptationNote,
    commerce: commerceSchedule(source, 6, undefined, adaptationNote),
  });
}

describe('Commerce director contract', () => {
  it('uses the complete packaged Skill, locked dialogue and original camera schema even for short timed scripts', async () => {
    const planner = (await prepare(script))!;
    const skill = readFileSync(new URL('../../src/services/commerce-dialogue/skills/commerce-dialogue/SKILL.md', import.meta.url), 'utf8');
    assert.equal(planner.instructions, skill.split('---').slice(2).join('---'));
    assert.equal(planner.model, 'deepseek-v4-flash');
    const payload = JSON.parse(planner.text);
    assert.deepEqual(Object.keys(payload), ['source', 'scenes', 'direction', 'roster']);
    assert.match(payload.scenes[0].pacing, /camera/);
    assert.deepEqual(payload.roster.map((r: { name: string }) => r.name), ['店主', '客人']);
    assert.equal(payload.scenes[1].lines[0].speaker, '画外店主');
    const plan = await planner.complete(output, planner.model);
    assert.equal(plan.templateId, 'commerce-dialogue/locked');
    assert.deepEqual(plan.characters.map(ch => ch.name), output.characters);
    assert.equal(buildDramaAdTurnaroundPrompt({ plan, config }), output.cast);
    assert.deepEqual(plan.lockedKeywords, ['水滴']);
    verifyDramaSourceTimeline(script, 6, plan.beats, 'original', plan.templateId);
    assert.deepEqual(plan.beats.map(scene => scene.durationSec), [8, 5]);
    const [a, b] = plan.beats.map(shot => compileDramaAdVideoPrompt({ shot, plan, hasProductReference: true }));
    assert.equal(a.split('\n')[2], output.shots[0].camera);
    assert.match(b, /榆木桌/);
    assert.match(b, /画外店主/);
    assert.doesNotMatch(b, /图2|山药片|旧杯/);
    assert.match(plan.srt, /水滴落在桌上/);
  });

  it('guides long reads and carries a voice across cuts without changing the template or replayed shots', async () => {
    const read = '不用砍价，只要每天访问活动页面，完成简单任务参与抽奖，抽到就能1元带回家，';
    const sentence = read.slice(0, -1) + '。';
    const source = [`店主：${read.repeat(2)}`, `客人：${sentence}`, `客人：${sentence}`, `店主：${sentence}`].join('\n');
    const planner = (await prepare(source, '轻松自然'))!;
    const { scenes, direction } = JSON.parse(planner.text);
    assert.equal(direction, '轻松自然');
    assert.deepEqual(scenes.map((s: { duration: number }) => s.duration), [9, 9, 9, 9, 9]);
    assert.deepEqual(scenes[0].lines, [{ speaker: '店主', text: read, start: 0.08 }]);
    assert.match(scenes[0].pacing, /camera/);
    assert.ok(scenes[0].pacing.includes('0.08–1.20s, 1.20–3.86s, 3.86–6.52s, 6.52–8.92s'));
    assert.match(scenes[0].pacing, /下段接着说/);
    assert.match(scenes[1].pacing, /承接上段/);
    assert.doesNotMatch(scenes[1].pacing, /下段接着说/); // New speaker.
    assert.doesNotMatch(scenes[3].pacing, /承接上段/); // Same speaker, complete previous sentence.
    const shots = Array.from({ length: 5 }, () => ({ name: '口播', camera: '0秒 店主示范。' }));
    const plan = await planner.complete({ ...output, shots }, planner.model);
    verifyDramaSourceTimeline(source, 6, plan.beats, 'smart', plan.templateId);
    assert.equal(plan.beats[0].camera, shots[0].camera);
    assert.doesNotMatch(plan.beats[0].visualPrompt, /承接上段|分组连读|下段接着说/);
    const prompts = plan.beats.map(shot => compileDramaAdVideoPrompt({ plan, shot }));
    assert.match(prompts[0], /0\.08–1\.20s.*下段接着说/);
    assert.match(prompts[1], /承接上段/);
    assert.doesNotMatch(prompts[2], /承接上段|下段接着说/);
    assert.equal(prompts[0].split(read).length, 2);
    const saved = { ...plan, beats: plan.beats.map(beat => ({ ...beat, deliveryGuide: undefined })) };
    assert.equal(compileDramaAdVideoPrompt({ plan: saved, shot: saved.beats[0] }), plan.beats[0].visualPrompt);
  });

  it('keeps unbroken lines intact and groups brief interjections', async () => {
    const plain = Array(5).fill('店主：这是真的可以带回家吗然后会一起包邮吗。').join('\n');
    const brief = Array(5).fill('店主：好，好，好，好，好，好，大家都可以一起带回家，一起拆开包装看看吧。').join('\n');
    assert.doesNotMatch(JSON.parse((await prepare(plain))!.text).scenes[0].pacing, /分组连读/);
    const { scenes } = JSON.parse((await prepare(brief))!.text);
    const ranges = [...scenes[0].pacing.matchAll(/([\d.]+)–([\d.]+)s/gu)];
    assert.ok(ranges.length >= 2 && ranges.length < 8);
    assert.ok(ranges.every(([, start, end]) => Number(end) - Number(start) >= 0.89));
  });

  it('keeps prices and quantities together for fixed and short scripts and adjusts direction for density', async () => {
    const price = '这只标价1,299.90元，现在只要39块9，三袋共380克，今天发货。';
    const fixed = `第1段 9秒\n店主：${price}\n第2段 4秒\n店主：${price}\n第3段 6秒\n客人：好。`;
    const planner = (await prepare(fixed))!;
    const plan = await planner.complete({ ...output, shots: [...output.shots, output.shots[0]] }, planner.model);
    verifyDramaSourceTimeline(fixed, 6, plan.beats, 'original', plan.templateId);
    assert.deepEqual(plan.beats.map(b => b.durationSec), [9, 4, 6]);
    const [regular, dense, sparse] = plan.beats.map(shot => compileDramaAdVideoPrompt({ plan, shot }));
    assert.equal(regular.match(/\d+\.\d+–\d+\.\d+s/gu)?.length, 4);
    assert.equal(regular.match(/1,299\.90元/gu)?.length, 1);
    assert.match(regular, /按语意连贯说完/);
    assert.match(dense, /台词密集.*避免吞字/);
    assert.match(sparse, /无声反应/);
    assert.doesNotMatch(sparse, /分组连读/);
    const short = (await prepare('店主：这个是39块9，今天就能发货，要不要试试？'))!;
    const shortPlan = await short.complete({ ...output, shots: output.shots.slice(0, 1) }, short.model);
    assert.equal(shortPlan.templateId, 'commerce-dialogue/locked');
    assert.match(compileDramaAdVideoPrompt({ plan: shortPlan, shot: shortPlan.beats[0] }), /分组连读/);
  });

  it('uses the director cast for ambiguous cues without treating speaker labels as compulsory names', async () => {
    const source = [
      '(1) 8s', '动作：小岚和阿航冲向电梯。', '走廊尽头传来一声：等一下！', '两人齐声：马上！',
      '(2) 5s', '小岚（画外）：门要关了。',
    ].join('\n');
    const planner = (await prepare(source))!;
    assert.equal(JSON.parse(planner.text).source, source);
    const cast = '红衣少女与背包青年，全身三视图。';
    const continuity = '两位乘客始终穿着同一套衣服。';
    const plan = await planner.complete({
      title: '赶电梯', characters: ['小岚', '阿航'], cast, continuity,
      shots: [{ name: '赶路', camera: '两人看向镜头外，一起回答。' }, { name: '关门', camera: '门缓缓合上。' }],
    }, planner.model);
    assert.deepEqual(plan.characters.map(ch => ch.name), ['小岚', '阿航']);
    assert.equal(plan.turnaroundPrompt, cast);
    assert.equal(plan.continuityNote, continuity);
    assert.deepEqual(plan.beats.flatMap(b => b.lines!.map(line => line.text)), ['等一下！', '马上！', '门要关了。']);
    verifyDramaSourceTimeline(source, 6, plan.beats, 'original', plan.templateId);
  });

  it('sends the example and its variants to the same planner and validates all required shot fields', async () => {
    const original = (await prepare(commerceSampleScript))!;
    const plain = JSON.parse(original.text);
    assert.equal(plain.source, commerceSampleScript);
    assert.equal(plain.direction, '');
    const planner = (await prepare(commerceSampleScript, '改成郊外露营'))!;
    const payload = JSON.parse(planner.text);
    assert.equal(payload.direction, '改成郊外露营');
    assert.deepEqual(payload.scenes, plain.scenes);
    assert.deepEqual(payload.scenes.map((s: { duration: number }) => s.duration), [8, 9, 10, 9, 9, 8]);
    const shots = payload.scenes.map((_: unknown, i: number) => ({ name: String(i), camera: '0秒 户外露营，切手部近景。' }));
    const response = {
      ...output, characters: ['女孩', '外星人'], cast: '女孩和外星人三视图', continuity: '女孩和外星人在营地。', shots,
    };
    const plan = await planner.complete(response, planner.model);
    verifyDramaSourceTimeline(commerceSampleScript, 6, plan.beats, 'smart', plan.templateId);
    assert.equal(plan.templateId, 'commerce-dialogue');
    assert.doesNotMatch(plan.beats[0].visualPrompt, /胡桃木|牛皮纸/);
    const legacy = await planner.complete({ ...response, characters: undefined }, planner.model);
    assert.equal(legacy.turnaroundPrompt, response.cast);
    await assert.rejects(planner.complete({ ...response, cast: ' ' }, planner.model), /分镜 JSON/);
    await assert.rejects(planner.complete({ ...response, continuity: '' }, planner.model), /分镜 JSON/);
    await assert.rejects(planner.complete({ ...response, shots: shots.slice(1) }, planner.model), /分镜 JSON/);
    await assert.rejects(planner.complete({ ...response, shots: [...shots, shots[0]] }, planner.model), /分镜 JSON/);
    await assert.rejects(planner.complete({ ...response, shots: shots.map(() => ({ name: '镜头', camera: '' })) }, planner.model), /分镜 JSON/);
    assert.equal(await prepare('Host: Welcome!'), undefined);
    assert.equal(await prepare('晨曦中的玻璃杯。'), undefined);
  });
});
