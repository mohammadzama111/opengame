import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isModelRunnableOnProvider } from '../../shared/gateway.ts';
import { buildOpenDesignPreviewModels } from '../../shared/opendesign-preview-catalog.ts';
import { buildGatewayStatus } from '../../src/services/model-gateway.ts';
import { OpenDesignModelGateway } from '../../src/services/opendesign-adapter.ts';

it('follows scoped Go catalog changes across modalities while preserving other billing states', () => {
  const lite = { ...buildOpenDesignPreviewModels().find(model => model.modelId === 'nano-banana-3-lite')!, source: 'live' as const };
  const flagship = { ...lite, id: 'opendesign:nano-banana-3', modelId: 'nano-banana-3' };
  const video = { ...lite, modality: 'video' as const, id: 'opendesign:new-video', modelId: 'new-video' };
  const audio = { ...lite, modality: 'audio' as const, id: 'opendesign:new-audio', modelId: 'new-audio' };
  const live = [lite, flagship, video, audio];
  const preview = { ...flagship, source: 'builtin' as const };
  const foreign = { ...lite, provider: 'account' as const, id: 'account:other' };
  const billing = { plan: 'go', mediaEntitlement: 'not-included' as const, hasBalance: false };
  const go = buildGatewayStatus([...live, preview, foreign], {}, billing).providers;
  assert.deepEqual(go[0]!.entitledModelIds, live.map(model => model.id));
  assert.equal(go[0]!.mediaEntitlement, 'not-included');
  assert.ok(live.every(model => isModelRunnableOnProvider(model, go)));
  assert.equal(isModelRunnableOnProvider(preview, go), false);
  const refreshed = buildGatewayStatus([video], {}, billing).providers;
  assert.deepEqual(live.filter(model => isModelRunnableOnProvider(model, refreshed)), [video]);
  for (const models of [[], [preview], [foreign]]) {
    assert.deepEqual(buildGatewayStatus(models, {}, billing).providers[0]!.entitledModelIds, []);
  }
  assert.deepEqual(buildGatewayStatus(live, {}, { ...billing, unavailable: true }).providers[0]!.entitledModelIds, []);
  const free = buildGatewayStatus(live, {}, { ...billing, plan: 'free', signupGrant: null }).providers;
  assert.deepEqual(live.filter(model => isModelRunnableOnProvider(model, free)), []);
  const pro = buildGatewayStatus(live, {}, { plan: 'pro', mediaEntitlement: 'included' }).providers;
  assert.deepEqual(live.filter(model => isModelRunnableOnProvider(model, pro)), live);
  const unknown = buildGatewayStatus([flagship, lite], {}, { plan: 'unknown', mediaEntitlement: 'unknown', unavailable: true }).providers;
  assert.equal(isModelRunnableOnProvider(flagship, unknown), true);
  assert.equal(isModelRunnableOnProvider(lite, unknown), true);
  assert.equal(isModelRunnableOnProvider({ ...lite, source: undefined }, unknown), false);
  assert.deepEqual(unknown[0]!.entitledModelIds, [flagship.id]);
  const publicStatus = buildGatewayStatus([flagship, lite], {}, null).providers;
  assert.equal(isModelRunnableOnProvider(flagship, publicStatus), false);
  assert.equal(isModelRunnableOnProvider(lite, publicStatus), false);
});

it('keeps the existing unknown-billing fallback when a downgrade leaves a cached Go catalog', async () => {
  const cache = new Map<string, string>();
  const ctx = { workspaceId: 'workspace', appUserId: 'member' };
  const rows = [
    { model: 'nano-banana-3', kind: 'image' },
    { model: 'nano-banana-3-lite', kind: 'image' },
    { model: 'previous-video', kind: 'video' },
  ];
  let downgraded = false;
  let catalogReads = 0;
  const gateway = new OpenDesignModelGateway({
    apiUrl: 'https://api.example.test',
    linkUrl: 'https://link.example.test',
    internalToken: 'test-token',
    billingSyncEnabled: true,
    cache: {
      async get(key) { return cache.get(key) ?? null; },
      async set(key, value) { cache.set(key, value); },
    },
    fetcher: async url => {
      if (String(url).includes('/billing/')) {
        return downgraded
          ? new Response(null, { status: 503 })
          : Response.json({ membershipTier: 'go', subscriptionEntitlementStatus: 'active' });
      }
      catalogReads++;
      return Response.json({ models: downgraded ? [] : rows });
    },
  });
  const models = await gateway.listMediaModels(ctx);
  const go = buildGatewayStatus(models, {}, await gateway.getBillingSummary(ctx)).providers;
  assert.deepEqual(go[0]?.entitledModelIds, rows.map(row => 'opendesign:' + row.model));

  downgraded = true;
  const cached = await gateway.listMediaModels(ctx);
  assert.equal(catalogReads, 1);
  assert.deepEqual(cached, models);
  const billing = await gateway.getBillingSummary(ctx);
  assert.equal(billing.errorStatus, 503);
  const fallback = buildGatewayStatus(cached, {}, billing).providers;
  assert.equal(fallback[0]?.plan, undefined);
  assert.equal(fallback[0]?.mediaEntitlement, 'unknown');
  // Main permits discovery during an outage but only lists the live flagship explicitly.
  assert.deepEqual(fallback[0]?.entitledModelIds, ['opendesign:nano-banana-3']);
  assert.deepEqual(cached.filter(model => isModelRunnableOnProvider(model, fallback)).map(model => model.modelId),
    rows.map(row => row.model));
  const refreshed = await gateway.listMediaModels(ctx, { refresh: true });
  assert.deepEqual(buildGatewayStatus(refreshed, {}, billing).providers[0]?.entitledModelIds, []);
});

it('requires a matching live entitlement even when cached video capabilities survive a successful downgrade to Free', async () => {
  const { cloudMcpCapabilities } = await import('../../studio/src/motion/mcpCloudGuide.ts');
  const prompt = cloudMcpCapabilities.find(item => item.id === 'media')!.prompt;
  const cache = new Map<string, string>();
  const ctx = { workspaceId: 'workspace', appUserId: 'member' };
  let plan = 'go';
  let catalogReads = 0;
  const gateway = new OpenDesignModelGateway({
    apiUrl: 'https://api.example.test',
    linkUrl: 'https://link.example.test',
    billingSyncEnabled: true,
    cache: {
      async get(key) { return cache.get(key) ?? null; },
      async set(key, value) { cache.set(key, value); },
    },
    fetcher: async url => {
      if (String(url).includes('/billing/')) return Response.json({ membershipTier: plan });
      catalogReads++;
      return Response.json({ models: plan === 'go' ? [{ model: 'previous-video', kind: 'video' }] : [] });
    },
  });
  const inspect = async () => {
    const models = await gateway.listMediaModels(ctx);
    const billing = await gateway.getBillingSummary(ctx);
    const status = buildGatewayStatus(models, {}, billing);
    const provider = status.providers[0]!;
    assert.equal(provider.plan, plan);
    assert.equal(provider.mediaEntitlement, 'not-included');
    assert.equal(status.capabilities.find(cap => cap.modality === 'video')?.available, true);
    assert.equal('upgrade' in status, false);
    const video = models.find(model => model.modality === 'video' && model.source === 'live')!;
    assert.equal(video.id, 'opendesign:previous-video');
    assert.equal(isModelRunnableOnProvider(video, status.providers), plan === 'go');
    return provider.entitledModelIds;
  };
  assert.deepEqual(await inspect(), ['opendesign:previous-video']);
  plan = 'free';
  assert.deepEqual(await inspect(), []);
  assert.equal(catalogReads, 1);
  assert.match(prompt, /not-included.*continue only if the same model ID appears in both the live catalog for the requested modality .* and the OpenDesign provider’s entitledModelIds/);
  assert.match(prompt, /If no ID matches, do not submit/);
});
