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
  await assert.rejects(planner.complete({ ...answer, cast: '队长和队员' }, 'offline'), /摄影师/);
  return { plan, commerce, payload };
}

describe('Shared dialogue and direction parsing', () => {
  it('passes named joint lines to the director once while locking individual cast members', async () => {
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
});
