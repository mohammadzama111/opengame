import { directorReadings, withDirectorVoices } from '../../src/services/workflow-app-drama-casting.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commerceSchedule } from '../../shared/drama-ad-template.ts';
import { extractSoftRoleRoster, verifyDramaSourceTimeline } from '../../src/services/workflow-app-drama-director.ts';
import { commercePlanner } from '../../src/services/workflow-app-drama-template.ts';
import { DEFAULT_DRAMA_AD_CONFIG as config } from '../../src/services/workflow-app-runner-helpers.ts';

const dialogue = [
  '队长说：这次比赛大家都很努力，我们和其他队的朋友一起拍张照吧！',
  '摄影师问道：奖牌要放在中间吗？大家先看向我，后排稍微站高一些。',
  '队员：我来举着奖牌，大家别动了，站在这里就能看到整个赛场。',
  '队长：等一下，把左边那面旗也拍进去吧，看镜头，笑一个！',
];

async function checkPlan(script: string) {
  const commerce = commerceSchedule(script)!;
  const planner = (await commercePlanner({ title: 'Final', requestId: 'test', config, script, commerce }))!;
  const payload = JSON.parse(planner.text);
  const cast = '队长、摄影师和队员';
  const answer = {
    title: '赛后合影', cast, continuity: cast, keywords: [],
    shots: commerce.timeline.shots.map(() => ({ name: '拍照', camera: '全体面向镜头。' })),
  };
  const plan = await planner.complete(answer, 'offline');
  verifyDramaSourceTimeline(script, 6, plan.beats, plan.timingMode, plan.templateId);
  assert.equal(payload.source, script);
  assert.deepEqual(payload.roster.map((role: { name: string }) => role.name), commerce.timeline.roles);
  assert.deepEqual(commerce.timeline.roles, ['队长', '摄影师', '队员']);
  assert.equal(plan.srt.match(/我们赢了/g)?.length, 1);
  assert.doesNotMatch(plan.srt, /运动服|指示牌/);
  const aliases = await planner.complete({ ...answer, cast: '领队和两名队友', characters: ['领队', '小敏', '小杰'] }, 'offline');
  assert.deepEqual(aliases.characters.map(c => c.name), ['领队', '小敏', '小杰']);
  await assert.rejects(planner.complete({ ...answer, cast: '' }, 'offline'), /JSON/);
  return { plan, commerce, payload };
}

describe('Shared dialogue and direction parsing', () => {
  it('passes named joint lines to the director once with an advisory roster', async () => {
    const source = ['队长、摄影师、队员，三人一起挥手：我们赢了！', ...dialogue, '备注：队员穿蓝色运动服。'].join('\n');
    const { commerce, payload } = await checkPlan(source);
    assert.equal(commerce.templateId, 'commerce-dialogue');
    assert.equal(commerce.timeline.turns, 5);
    assert.equal(payload.scenes[0].lines[0].speaker, '队长、摄影师、队员（齐声）');
    assert.deepEqual(extractSoftRoleRoster(source).map(r => r.name), commerce.timeline.roles);
  });

  it('preserves explicit timing and lets the director resolve unnamed groups from context', async () => {
    const source = ['(1) 8s', '体育馆内，接力赛结束，众人齐声：我们赢了！', dialogue[0],
      '(2) 10s', dialogue[1], dialogue[2], '注意：背后的指示牌保持可见。'].join('\n');
    const { commerce, plan } = await checkPlan(source);
    assert.equal(commerce.timeline.timingMode, 'original');
    assert.deepEqual(plan.beats.map(shot => shot.durationSec), [8, 10]);
    assert.equal(plan.beats[0].lines?.[0].speaker, '齐声');
  });

  it('distinguishes named speakers from addresses, actions, metadata and voice-only roles', () => {
    const script = '场景：礼堂。\n礼堂里，小方说：准备好了吗？\n甲和乙齐声说：准备好了！\n小方对甲和乙说：开始吧。\n旁白：比赛开始。';
    const timeline = commerceSchedule(script)!.timeline;
    assert.deepEqual(timeline.roles, ['小方', '甲', '乙']);
    assert.equal(timeline.turns, 4);
    assert.deepEqual(timeline.shots.flatMap(s => s.lines.map(l => l.text)).join(''), '准备好了吗？准备好了！开始吧。比赛开始。');
  });

  it('uses the same semantic reading for the cast, camera prompts, dialogue, captions and resume', async () => {
    const script = [
      '(1) 8s', '厨房里传来一声：可以开饭了！', '布光方案：左侧透进落日余晖。',
      '(2) 8s', '楼下大妈边扫地边喊：等我一下！', '两人一起说：好呀！',
    ].join('\n');
    const commerce = commerceSchedule(script)!;
    const planner = (await commercePlanner({ title: 'A', requestId: 'test', config, script, commerce }))!;
    const answer = {
      title: '晚餐', cast: '一位短发阿姨，两位小朋友，持盘的店员', characters: ['阿姨', '小林', '小周', '店员'],
      continuity: '厨房外有台阶，走廊通向院门。',
      shots: [
        { name: '开饭', camera: '夕阳从左侧照到店员脸上。', voices: [
          { speaker: '厨师', delivery: 'off' }, { direction: '布光方案：左侧透进落日余晖。' },
        ] },
        { name: '回应', camera: '两人点头。', voices: [
          { speaker: '阿姨', delivery: 'on' }, { speaker: '小林和小周', delivery: 'group' },
        ] },
      ],
    };
    const plan = await planner.complete(answer, 'offline');
    assert.deepEqual(plan.characters.map(c => c.name), answer.characters);
    assert.deepEqual(plan.beats.flatMap(s => s.lines!.map(l => l.speaker)), ['厨师', '阿姨', '小林和小周']);
    assert.deepEqual(plan.beats.map(s => s.durationSec), [8, 8]);
    assert.equal(plan.beats[0].lines![0].offscreen, true);
    assert.match(plan.beats[0].visualPrompt, /画外厨师/);
    assert.doesNotMatch(plan.beats[0].visualPrompt, /厨房里传来一声|布光方案/);
    assert.doesNotMatch(plan.srt, /落日余晖/);
    assert.equal(plan.srt.match(/好呀/g)?.length, 1);
    const verify = (beats: typeof plan.beats) => verifyDramaSourceTimeline(script, 6, beats, plan.timingMode,
      plan.templateId, plan.durationChoicesSec, plan.voiceReadings);
    verify(JSON.parse(JSON.stringify(plan.beats)));
    const first = plan.beats[0];
    for (const change of [{ text: '替换' }, { startSec: 2 }, { speaker: '别人' }, { offscreen: undefined }]) {
      assert.throws(() => verify([{ ...first, lines: [{ ...first.lines![0], ...change }] }, plan.beats[1]]), /mismatch/);
    }
    for (const voices of [[], [{ direction: '开饭' }, { direction: '落日' }], [{ speaker: 'a\nb', delivery: 'off' }, null]]) {
      const fallback = await planner.complete({ ...answer, shots: [{ ...answer.shots[0], voices }, answer.shots[1]] }, 'offline');
      assert.deepEqual(fallback.beats[0].lines, commerce.timeline.shots[0].lines);
    }
  });

  it('keeps wrapped dialogue and only excludes an unambiguous, intact source direction', () => {
    const script = '(1) 8s\n甲：明天几点出发？\n（乙：上午八点，车站集合。）\n甲：那就这么定了！\n(2) 5s\n乙：上午八点，车站集合。';
    const { timeline } = commerceSchedule(script)!;
    assert.deepEqual(timeline.shots[0].lines.map(l => l.speaker), ['甲', '乙', '甲']);
    const readings = directorReadings(script, timeline, [
      { voices: [{ speaker: '甲', delivery: 'on' }, { direction: '乙：上午八点，车站集合。' }, { speaker: '甲', delivery: 'on' }] },
      { voices: [{ direction: '乙：上午八点，车站集合。' }] },
    ]);
    assert.deepEqual(withDirectorVoices(timeline, readings), timeline);
  });

  it('replays existing speaker labels from the stored plan but never trusts edited words or times', () => {
    const script = '(1) 5s\n男生路人：陪我走一段吧。';
    const { timeline, templateId } = commerceSchedule(script)!;
    const lines = [{ ...timeline.shots[0].lines[0], speaker: '男生' }];
    const beat = { index: 1, lines, durationSec: 5, dialogue: '男生: 陪我走一段吧。', camera: '', action: '', visualPrompt: '' };
    const verify = (shot: typeof beat) => verifyDramaSourceTimeline(script, 6, [shot], 'original', templateId,
      undefined, undefined, [beat]);
    verify(beat);
    for (const edit of [{ speaker: '旁人' }, { text: '改动' }, { startSec: 1 }]) {
      assert.throws(() => verify({ ...beat, lines: [{ ...lines[0], ...edit }] }), /mismatch/);
    }
  });
});
