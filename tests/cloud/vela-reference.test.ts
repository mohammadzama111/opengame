import assert from 'node:assert/strict';
import test from 'node:test';
import { OPEN_DESIGN_MAX_SOURCE_REFERENCE_BYTES } from '../../shared/asset-limits.ts';
import { fitVelaReference, preserveReferenceDimensions } from '../../src/services/vela-reference.ts';

test('video frames and coordinate-based edits keep their original dimensions', () => {
  const job = { modality: 'image', parameters: {}, references: [{}] };
  assert.equal(preserveReferenceDimensions({ ...job, modality: 'video' }), true);
  for (const role of ['first_frame', 'last_frame']) assert.equal(preserveReferenceDimensions(job, role), true);
  for (const parameters of [{ mask_asset_id: 'asset' }, { markupAssetId: 'asset' }, { bounding_box: [1, 2] }, { edit: { crop: true } }]) {
    assert.equal(preserveReferenceDimensions({ ...job, parameters }), true);
  }
  assert.equal(preserveReferenceDimensions({ ...job, parameters: { output: { resolution: '2K' } } }, 'reference'), false);
});

test('unsupported, mislabeled and oversized inputs bypass the private image codec', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff]);
  const oversized = Buffer.alloc(OPEN_DESIGN_MAX_SOURCE_REFERENCE_BYTES + 1);
  jpeg.copy(oversized);
  for (const [bytes, mimeType] of [[jpeg, 'video/mp4'], [jpeg, 'image/png'], [oversized, 'image/jpeg']] as const) {
    assert.equal(await fitVelaReference({ bytes, mimeType, idempotencyKey: 'test' }, 2), bytes);
  }
});
