import assert from 'node:assert/strict';
import { it } from 'node:test';
import { GatewayError, type GatewaySubmitInput } from '../../src/services/model-gateway.ts';
import { OpenDesignModelGateway } from '../../src/services/opendesign-adapter.ts';
import { classifyPreSubmitBusyError } from '../../src/workers/media-queue-policy.ts';

const input: GatewaySubmitInput = {
  jobId: 'receipt-test', modality: 'video', mode: 'text-to-video', modelId: 'clip',
  prompt: 'A mountain lake', parameters: {}, inputs: [],
};
const ctx = { workspaceId: 'workspace', idempotencyKey: 'receipt-key' };
const options = { apiUrl: 'https://api.example.test', linkUrl: 'https://link.example.test' };

function assertUnknown(error: unknown) {
  assert.ok(error instanceof GatewayError);
  assert.equal(error.outcomeUnknown, true);
  assert.equal(error.retryable, false);
  assert.equal(classifyPreSubmitBusyError(error).canRequeue, false);
  return true;
}

for (const [description, submit] of [
  ['non-JSON 202', () => { throw Object.assign(new Error('not JSON'), { status: 202, code: 'invalid_json_response' }); }],
  ['empty task ID', () => ({ taskId: '' })],
  ['invalid task ID', () => ({ taskId: '../invalid' })],
  ['connection reset', () => { throw new TypeError('connection reset'); }],
  ['unconfirmed 503', () => { throw Object.assign(new Error('gateway failure'), { status: 503, code: 'provider_error' }); }],
] as const) {
  it(`keeps an ambiguous SDK submission with ${description} unknown after an inconclusive lookup`, async () => {
    const calls: string[] = [];
    const gateway = new OpenDesignModelGateway({
      ...options,
      fetcher: async () => { calls.push('unexpected HTTP fallback'); return Response.json({}); },
      velaClient: () => ({
        async prepare(envelope) { return { ...envelope, rule_version: 'v1' }; },
        async submitPrepared(_prepared, controls) {
          calls.push('submit');
          await controls.onSubmissionKey?.({ idempotencyKey: controls.idempotencyKey, fingerprint: 'a'.repeat(64) });
          return submit();
        },
        videos: { async recover() {
          calls.push('recover');
          return { status: 'pending', taskId: 'unconfirmed' };
        } },
      }),
    });
    await assert.rejects(gateway.submitTask({ ...ctx, mediaSdkEnabled: true }, input), assertUnknown);
    assert.deepEqual(calls, ['submit', 'recover']);
  });
}
