import { amrMediaRoot } from '../../gateway/amr-media-paths.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GatewayError, type GatewaySubmitInput } from '../../src/services/model-gateway.ts';
import { OpenDesignModelGateway } from '../../src/services/opendesign-adapter.ts';

const options = { fetcher: async (): Promise<never> => assert.fail('Unexpected HTTP call'), apiUrl: 'https://amr.example.test', linkUrl: 'https://link.example.test' };
const ctx = { workspaceId: 'ws-1', idempotencyKey: 'idem-1' };
const input: GatewaySubmitInput = {
  jobId: 'job-1',
  modality: 'video',
  mode: 'text-to-video',
  modelId: 'magi-2',
  prompt: 'Cinematic shot',
  parameters: { ratio: 'adaptive', duration: 8, resolution: '1080p', generate_audio: true },
  inputs: [{ remoteAssetId: 'med_frame_1', role: 'first_frame' }],
};
const expected = {
  ...input.parameters,
  model: input.modelId,
  prompt: input.prompt,
  images: [{ asset_id: 'med_frame_1', role: 'first_frame' }],
};

describe('SDK paid submission', () => {
  for (const outcome of ['accepted', 'rejected', 'timeout', 'invalid receipt', 'checkpoint_failed']) {
    it(`uses one paid SDK call and no HTTP fallback on ${outcome}`, async () => {
      const calls: unknown[] = [];
      const signal = new AbortController().signal;
      const gateway = new OpenDesignModelGateway({
        ...options,
        apiUrl: 'https://amr-api.open-design.ai',
        clientSource: 'openmotion',
        velaClient: () => ({
          async prepare(envelope) {
            return { ...envelope, rule_version: 'v1' };
          },
          async submitPrepared(prepared, controls) {
            calls.push([prepared, controls.idempotencyKey, controls.headers, controls.signal === signal]);
            if (outcome === 'rejected') throw { status: 400, code: 'invalid_request', issues: [{ path: 'duration' }] };
            if (outcome === 'timeout') throw { code: 'timeout' };
            if (outcome === 'checkpoint_failed') throw { code: 'checkpoint_failed', taskId: 'task-1' };
            return { taskId: outcome === 'invalid receipt' ? '' : 'task-1' };
          },
        }),
        fetcher: async () => {
          calls.push('unexpected HTTP fallback');
          return Response.json({ task_id: 'unexpected' });
        },
      });
      const attempt = gateway.submitTask({ ...ctx, mediaSdkEnabled: true, signal }, input);
      if (outcome === 'accepted' || outcome === 'checkpoint_failed') {
        assert.deepEqual(await attempt, { remoteTaskId: 'task-1' });
      } else {
        await assert.rejects(attempt, (error: unknown) => {
          assert.ok(error instanceof GatewayError);
          assert.equal(error.outcomeUnknown, outcome !== 'rejected');
          assert.equal(error.retryable, false);
          if (outcome === 'rejected') assert.deepEqual(error.invalidParams, ['duration']);
          return true;
        });
      }
      assert.deepEqual(calls, [[
        { operation: 'videos.tasks', request: expected, rule_version: 'v1' },
        ctx.idempotencyKey,
        { 'X-Source-Product': 'openmotion', 'X-OpenMotion-Job-Id': input.jobId },
        true,
      ]]);
    });
  }
});

it('keeps standalone resolution flat for AMR size matching and preserves explicit image profiles', async () => {
  const requests: unknown[] = [];
  const gateway = new OpenDesignModelGateway({
    ...options,
    velaClient: () => ({
      async prepare(envelope) {
        requests.push(envelope.request);
        return { ...envelope, rule_version: 'v1' };
      },
      async submitPrepared(prepared) {
        requests.push(prepared.request);
        return { taskId: 'image-1' };
      },
    }),
  });
  const profile = { aspect_ratio: '16:9', resolution: '1K' };
  const cases = [
    [{ resolution: '1K' }, { resolution: '1K' }],
    [profile, { output: profile }],
    [{ output: { resolution: '1K' } }, { output: { resolution: '1K' } }],
  ] as const;
  for (const [parameters, expectedParameters] of cases) {
    await gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, {
      jobId: 'image-1', modality: 'image', mode: 'text-to-image', modelId: 'picture',
      prompt: 'Sunrise', inputs: [], parameters,
    });
    const request = { model: 'picture', prompt: 'Sunrise', ...expectedParameters };
    assert.deepEqual(requests.splice(0), [request, request]);
  }
});

async function verifySubmission(job: GatewaySubmitInput, operation: string, request: Record<string, unknown>) {
  const calls: unknown[] = [];
  const gateway = new OpenDesignModelGateway({
    ...options,
    velaClient: () => ({
      async prepare(envelope) {
        calls.push(envelope);
        const reordered = JSON.parse(JSON.stringify(envelope.request, (_key, value) =>
          value && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(Object.entries(value).reverse()) : value));
        return { operation: envelope.operation, request: { seed: 42, ...reordered }, rule_version: 'v1' };
      },
      async submitPrepared(prepared, controls) {
        calls.push([prepared.operation, JSON.stringify(prepared.request), controls.idempotencyKey]);
        return { taskId: 'accepted' };
      },
    }),
  });
  assert.deepEqual(await gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, job), { remoteTaskId: 'accepted' });
  assert.deepEqual(calls, [
    { operation, request },
    [operation, JSON.stringify({ ...request, seed: 42 }), ctx.idempotencyKey],
  ]);
}

it('routes text-only image generation without adding reference fields', async () => {
  await verifySubmission({
    ...input, modality: 'image', mode: 'text-to-image', modelId: 'picture', inputs: [], parameters: { size: '1792x1024' },
  }, 'images.generations', { size: '1792x1024', model: 'picture', prompt: input.prompt });
});

it('routes image edits with ordered uploaded assets and an explicit output profile', async () => {
  const profile = { aspect_ratio: '16:9', resolution: '2K' };
  await verifySubmission({
    ...input, modality: 'image', mode: 'text-to-image', modelId: 'picture', parameters: profile,
    inputs: [{ remoteAssetId: 'b' }, { remoteAssetId: 'a' }],
  }, 'images.edits', { output: profile, model: 'picture', prompt: input.prompt, images: ['b', 'a'] });
});

it('preserves video framing, duplicate references, mixed roles and implicit role defaults', async () => {
  await verifySubmission({ ...input, inputs: [{ remoteAssetId: 'med_frame_1' }] }, 'videos.tasks', expected);
  await verifySubmission({ ...input, inputs: [
    { remoteAssetId: 'a', role: 'first_frame' }, { remoteAssetId: 'b' },
    { remoteAssetId: 'a', role: 'reference' }, { remoteAssetId: 'c', role: 'last_frame' },
  ] }, 'videos.tasks', { ...expected, images: [
    { asset_id: 'a', role: 'first_frame' }, { asset_id: 'b', role: 'reference' },
    { asset_id: 'a', role: 'reference' }, { asset_id: 'c', role: 'last_frame' },
  ] });
});

it('prepares speech, music and sound effects using their respective wire formats', async () => {
  await verifySubmission({
    ...input, modality: 'audio', mode: 'text-to-speech', modelId: 'elevenlabs-v3', inputs: [],
    parameters: { voice: 'custom', speed: 1.1 },
  }, 'audio.speech', {
    model: 'elevenlabs-v3', voice: 'custom', parameters: { voice_settings: { speed: 1.1 }, text: input.prompt },
  });
  for (const audioKind of ['music', 'sfx'] as const) {
    const modelId = audioKind;
    const model = {
      id: 'opendesign:' + modelId, provider: 'opendesign', modelId, label: modelId, audioKind,
      modality: 'audio', mode: 'text-to-audio', source: 'live',
    } as const;
    const music = audioKind === 'music';
    await verifySubmission({
      ...input, modality: 'audio', mode: 'text-to-audio', modelId, model, inputs: [], parameters: { duration: 5 },
    }, music ? 'audio.music' : 'audio.sound-effects', {
      model: modelId, parameters: music ? { music_length_ms: 5000, prompt: input.prompt } : { duration: 5, text: input.prompt },
    });
  }
});

it('rejects conflicting uploaded and inline references before preparation', async () => {
  const gateway = new OpenDesignModelGateway({
    ...options, velaClient: () => assert.fail('Unexpected SDK call'), fetcher: async () => assert.fail('Unexpected HTTP call'),
  });
  await assert.rejects(gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, {
    ...input, parameters: { images: ['other'] },
  }), { status: 400, code: 'invalid_request' });
});

it('keeps unbound jobs on the legacy submission path with the original key', async () => {
  const calls: unknown[] = [];
  const gateway = new OpenDesignModelGateway({
    ...options, velaClient: () => assert.fail('Unexpected SDK call'),
    fetcher: async (url, init) => {
      calls.push([String(url), new Headers(init?.headers).get('idempotency-key'), JSON.parse(String(init?.body))]);
      return Response.json({ task_id: 'legacy' });
    },
  });
  assert.deepEqual(await gateway.submitTask(ctx, {
    ...input, modality: 'audio', mode: 'text-to-speech', modelId: 'elevenlabs-v3', parameters: { voice: 'custom' }, inputs: [],
  }), { remoteTaskId: 'legacy' });
  assert.deepEqual(calls, [[options.apiUrl + amrMediaRoot + '/audio/speech', ctx.idempotencyKey,
    { model: 'elevenlabs-v3', voice: 'custom', parameters: { text: input.prompt } }]]);
});
for (const failure of ['rejected', 'changed', 'missing version', 'wrong operation', 'changed role', 'provisional']) {
  it(`does not submit after prepare failure: ${failure}`, async () => {
    let submits = 0;
    const gateway = new OpenDesignModelGateway({
      ...options,
      velaClient: () => ({
        async submitPrepared() { submits++; return { taskId: 'unexpected' }; },
        async prepare({ operation, request }) {
          if (failure === 'rejected') throw Object.assign(new Error('private detail'), { status: 400, issues: [{ path: 'duration' }] });
          if (failure === 'changed') delete request.duration;
          if (failure === 'changed role') request.images = [{ asset_id: 'med_frame_1', role: 'reference' }];
          return {
            operation: failure === 'wrong operation' ? 'images.edits' : operation,
            request,
            provisional: failure === 'provisional',
            rule_version: failure === 'missing version' ? '' : 'v1',
          };
        },
      }),
      fetcher: async () => {
        submits++;
        return Response.json({ task_id: 'unexpected' });
      },
    });
    await assert.rejects(gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, input), (err: unknown) => {
      assert.ok(err instanceof GatewayError);
      assert.equal(err.status, failure === 'rejected' ? 400 : 502);
      assert.doesNotMatch(err.message, /private/);
      if (failure === 'rejected') assert.deepEqual(err.invalidParams, ['duration']);
      return true;
    });
    assert.equal(submits, 0);
  });
}
