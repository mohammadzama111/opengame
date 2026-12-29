import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeToolName } from '../../tracking/v2/contract.ts';

describe('OpenDesign Tracking v2 — Cloud Internet Image Search & Import Tool Normalization (OPEND-7028)', () => {
  it('maps opendesign_image_search and opendesign_image_import across bare and MCP-prefixed forms', () => {
    assert.equal(normalizeToolName('opendesign_image_search'), 'opendesign_search');
    assert.equal(normalizeToolName('mcp__pilot__opendesign_image_search'), 'opendesign_search');
    assert.equal(normalizeToolName('opendesign_image_import'), 'asset_manage');
    assert.equal(normalizeToolName('mcp__pilot__opendesign_image_import'), 'asset_manage');
  });
});
