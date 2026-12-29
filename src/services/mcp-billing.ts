import { nextMcpSubscription } from '../../shared/external-media-mcp.ts';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  buildPlacementId,
  directAttributedBillingUrl,
  type MonetizationModality,
  type ProductId,
} from '../../shared/product-identity.ts';
import {
  signSignedTokenEnvelope,
  verifySignedTokenEnvelope,
  type SignedTokenEnvelopeFormat,
} from '../auth/signed-token-envelope.ts';
import type { AuthKeyValueCache } from '../auth/store.ts';
import type { AuthContext } from '../contracts/auth.ts';
import type { AppConfig } from '../infra/config.ts';
import type { GatewayBillingSummary } from './model-gateway.ts';

// ---------------------------------------------------------------------------
// Constants & Pricing Catalog
// ---------------------------------------------------------------------------

export const MCP_BILLING_TOKEN_TTL_SECONDS = 15 * 60;
export const MCP_BILLING_SHORT_CODE_PREFIX = 's_';
const MCP_BILLING_SHORT_CODE_RE = /^s_[A-Za-z0-9_-]{10,16}$/;

export function mcpBillingShortCodeCacheKey(code: string): string {
  return `om:mcp-billing:link:${code}`;
}

export function isMcpBillingShortCode(value: string | null | undefined): value is string {
  return typeof value === 'string' && MCP_BILLING_SHORT_CODE_RE.test(value);
}

export const MCP_BILLING_TOKEN_FORMAT: SignedTokenEnvelopeFormat = {
  prefix: 'om_mb_',
  keyDomain: 'mcp-billing-shortlink:v1',
  maxLength: 2048,
};

export type McpBillingReason =
  | 'insufficient_balance'
  | 'quota_exceeded'
  | 'tier_model_not_entitled'
  | 'billing_past_due'
  | 'proactive_checkout';

export type McpBillingTargetKind = 'topup' | 'upgrade';
export type McpBillingPlanTier = 'plus' | 'pro' | 'max';
export type McpBillingLocale = 'en' | 'zh' | 'ja' | 'ko';
export type McpBillingHookId =
  | 'insufficient_balance_gate'
  | 'plan_tier_gate'
  | 'recharge_prompt'
  | 'free_limit_gate';
export type McpBillingEntrySource =
  | 'agent_media_balance_low'
  | 'agent_media_upgrade_free'
  | 'agent_media_upgrade_go'
  | 'agent_media_upgrade_plus'
  | 'agent_media_upgrade_pro'
  | 'balance_gate_topup';

export interface McpTopupPackOption {
  readonly kind: 'topup';
  readonly id: 'topup_10' | 'topup_20' | 'topup_50';
  readonly label: string;
  readonly amountUsd: 10 | 20 | 50;
  readonly payAsYouGoOnly: true;
  readonly approxImages: number;
  readonly approxVideos: number;
  readonly recommended?: boolean;
}

export interface McpPlanOption {
  readonly kind: 'upgrade';
  readonly plan: McpBillingPlanTier;
  readonly label: string;
  readonly monthlyPriceUsd: number;
  readonly includesMultimodal: true;
  readonly summary: string;
  readonly recommended?: boolean;
}

export const MCP_TOPUP_PACKS: readonly McpTopupPackOption[] = [
  {
    kind: 'topup',
    id: 'topup_10',
    label: '$10 Pay-As-You-Go Top-Up',
    amountUsd: 10,
    payAsYouGoOnly: true,
    approxImages: 125,
    approxVideos: 16,
    recommended: true,
  },
  {
    kind: 'topup',
    id: 'topup_20',
    label: '$20 Pay-As-You-Go Top-Up',
    amountUsd: 20,
    payAsYouGoOnly: true,
    approxImages: 250,
    approxVideos: 33,
  },
  {
    kind: 'topup',
    id: 'topup_50',
    label: '$50 Pay-As-You-Go Top-Up',
    amountUsd: 50,
    payAsYouGoOnly: true,
    approxImages: 625,
    approxVideos: 83,
  },
] as const;

export const MCP_PLAN_OPTIONS: readonly McpPlanOption[] = [
  {
    kind: 'upgrade',
    plan: 'plus',
    label: 'Plus ($16/mo)',
    monthlyPriceUsd: 16,
    includesMultimodal: true,
    summary: 'Unlocks all multimodal image, video, speech & music models in MCP + monthly usage allowance',
    recommended: true,
  },
  {
    kind: 'upgrade',
    plan: 'pro',
    label: 'Pro ($80/mo)',
    monthlyPriceUsd: 80,
    includesMultimodal: true,
    summary: 'Higher monthly usage allowance for frequent video & creative production',
  },
  {
    kind: 'upgrade',
    plan: 'max',
    label: 'Max ($160/mo)',
    monthlyPriceUsd: 160,
    includesMultimodal: true,
    summary: 'Maximum monthly usage allowance for high-volume studio & team workloads',
  },
] as const;

const ESTIMATED_COST_USD_BY_MODALITY: Readonly<Record<MonetizationModality, number>> = {
  image: 0.08,
  audio: 0.15,
  video: 0.60,
  all: 0.15,
};

const VALID_TOPUP_AMOUNTS = new Set<number>([10, 20, 50]);
const VALID_PLANS = new Set<string>(['plus', 'pro', 'max']);

export interface McpBillingTokenPayload {
  readonly v: 1;
  readonly uid: string;
  readonly aid: string | null;
  readonly wid: string;
  readonly ewid: string | null;
  readonly k: McpBillingTargetKind;
  readonly amt?: 10 | 20 | 50;
  readonly plan?: McpBillingPlanTier;
  readonly iv?: 'month' | 'year';
  readonly eid: string;
  readonly hk: McpBillingHookId;
  readonly src: McpBillingEntrySource;
  readonly cl: string;
  readonly st: string;
  readonly mod: MonetizationModality;
  readonly iat: number;
  readonly exp: number;
}

export interface McpBillingGuidance {
  readonly reason: McpBillingReason;
  readonly currentPlan: string;
  readonly mediaEntitlement: 'included' | 'not-included' | 'unknown';
  readonly currentBalanceUsd: number | null;
  readonly estimatedCostUsd: number;
  readonly shortfallUsd: number | null;
  readonly recommendedKind: McpBillingTargetKind;
  readonly recommendedAmountUsd?: 10 | 20 | 50;
  readonly recommendedPlan?: McpBillingPlanTier;
  readonly checkoutUrl: string;
  readonly topupUrl: string;
  readonly upgradeUrl?: string;
  readonly entryId: string;
  readonly hookId: McpBillingHookId;
  readonly entrySource: McpBillingEntrySource;
  readonly placementId: string;
  readonly mcpClient: string;
  readonly expiresAt: string;
  readonly instruction: string;
  readonly cardText: string;
}

export interface McpBillingLinkOptions {
  readonly kind: McpBillingTargetKind;
  readonly amountUsd?: number;
  readonly plan?: string;
  readonly billingInterval?: 'month' | 'year';
  readonly entryId?: string;
  readonly hookId?: McpBillingHookId;
  readonly entrySource?: McpBillingEntrySource;
  readonly mcpClient?: string | null;
  readonly studioId?: string | null;
  readonly modality?: string | null;
  readonly nowSeconds?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function resolveMcpBillingSecret(
  config: Pick<AppConfig, 'SESSION_SECRET' | 'OIDC_CLIENT_SECRET' | 'OPENDESIGN_S2S_API_KEY'>,
): string {
  const candidates = [
    config.SESSION_SECRET,
    config.OIDC_CLIENT_SECRET,
    config.OPENDESIGN_S2S_API_KEY,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return 'dev-local-mcp-billing-secret-do-not-use-in-prod';
}

export function normalizeMcpClientSegment(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (!cleaned) return 'unknown';
  if (cleaned.includes('workbuddy')) return 'workbuddy';
  if (cleaned.includes('codex')) return 'codex';
  if (cleaned.includes('claude')) return 'claude';
  if (cleaned.includes('deepseek') || cleaned.includes('dsh')) return 'deepseek_harness';
  if (cleaned.includes('antigravity')) return 'antigravity';
  if (cleaned.includes('cursor')) return 'cursor';
  if (cleaned.includes('opencode')) return 'opencode';
  if (cleaned.includes('windsurf')) return 'windsurf';
  if (cleaned.includes('chatgpt')) return 'chatgpt';
  if (cleaned.includes('doubao')) return 'doubao';
  if (cleaned.includes('hermes')) return 'hermes';
  if (cleaned.includes('trae')) return 'trae';
  if (cleaned.includes('pat')) return 'pat';
  return cleaned
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 31) || 'other';
}

export function normalizeModalitySegment(raw: string | null | undefined): MonetizationModality {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (cleaned === 'image' || cleaned === 'video' || cleaned === 'audio') return cleaned;
  return 'all';
}

export function normalizeTopupAmount(raw: unknown): 10 | 20 | 50 {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (VALID_TOPUP_AMOUNTS.has(n)) return n as 10 | 20 | 50;
  if (Number.isFinite(n) && n > 20) return 50;
  if (Number.isFinite(n) && n > 10) return 20;
  return 10;
}

export function normalizePlanOption(raw: unknown): McpBillingPlanTier {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return VALID_PLANS.has(s) ? (s as McpBillingPlanTier) : 'plus';
}

export function normalizeMcpBillingLocale(raw: string | null | undefined): McpBillingLocale {
  const s = (raw ?? '').trim().toLowerCase();
  if (s.startsWith('zh')) return 'zh';
  if (s.startsWith('ja')) return 'ja';
  if (s.startsWith('ko')) return 'ko';
  return 'en';
}

/**
 * Resolves the next sensible upgrade tier given the user's current plan so a Plus subscriber
 * is never prompted to "Upgrade to Plus" (Plus -> Pro, Pro -> Max, Max -> null).
 */
export function resolveNextUpgradePlan(
  currentPlan: string,
  explicitPlan?: McpBillingPlanTier,
  mediaEntitlement?: 'included' | 'not-included' | 'unknown',
): McpBillingPlanTier | null {
  const next = nextMcpSubscription(currentPlan, mediaEntitlement);
  return next ? explicitPlan ?? next : null;
}

export function estimateTaskCostUsd(modality: MonetizationModality, explicitUsd?: number): number {
  if (typeof explicitUsd === 'number' && Number.isFinite(explicitUsd) && explicitUsd > 0) {
    return Number(explicitUsd.toFixed(4));
  }
  return ESTIMATED_COST_USD_BY_MODALITY[modality] ?? ESTIMATED_COST_USD_BY_MODALITY.all;
}

export function classifyMcpBillingErrorCode(rawCode?: string | null): McpBillingReason | null {
  if (!rawCode) return null;
  const normalized = rawCode.trim().toLowerCase();
  if (
    normalized === 'insufficient_balance' ||
    normalized === 'balance_low' ||
    normalized === 'insufficient_credits' ||
    normalized === 'credits_exhausted' ||
    normalized === 'payment_required'
  ) {
    return 'insufficient_balance';
  }
  if (normalized === 'quota_exceeded') {
    return 'quota_exceeded';
  }
  if (
    normalized === 'tier_model_not_entitled' ||
    normalized === 'tier_request_kind_not_entitled' ||
    normalized === 'model_access_denied' ||
    normalized === 'plan_not_entitled' ||
    normalized === 'entitlement_required'
  ) {
    return 'tier_model_not_entitled';
  }
  if (normalized === 'billing_past_due') {
    return 'billing_past_due';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Signed Shortlink Minting & Verification
// ---------------------------------------------------------------------------

export function mintMcpBillingShortlink(
  config: Pick<AppConfig, 'APP_PUBLIC_ORIGIN' | 'SESSION_SECRET' | 'OIDC_CLIENT_SECRET' | 'OPENDESIGN_S2S_API_KEY'>,
  auth: AuthContext,
  options: McpBillingLinkOptions,
): {
  url: string;
  token: string;
  entryId: string;
  placementId: string;
  mcpClient: string;
  expiresAt: string;
  payload: McpBillingTokenPayload;
} {
  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const expSec = nowSec + MCP_BILLING_TOKEN_TTL_SECONDS;
  const entryId = options.entryId ?? randomUUID();
  const mcpClient = normalizeMcpClientSegment(options.mcpClient ?? auth.clientName);
  const studioId = (options.studioId ?? 'assets').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 31) || 'assets';
  const modality = normalizeModalitySegment(options.modality);
  const hookId: McpBillingHookId =
    options.hookId ?? (options.kind === 'upgrade' ? 'plan_tier_gate' : 'insufficient_balance_gate');
  const entrySource: McpBillingEntrySource =
    options.entrySource ?? (options.kind === 'upgrade' ? 'agent_media_upgrade_free' : 'agent_media_balance_low');

  const payload: McpBillingTokenPayload = {
    v: 1,
    uid: auth.userId,
    aid: auth.appUserId ?? null,
    wid: auth.workspaceId,
    ewid: auth.externalWorkspaceId ?? null,
    k: options.kind,
    ...(options.kind === 'topup' ? { amt: normalizeTopupAmount(options.amountUsd) } : {}),
    ...(options.kind === 'upgrade'
      ? {
          plan: normalizePlanOption(options.plan),
          ...(options.billingInterval === 'year' ? { iv: 'year' as const } : {}),
        }
      : {}),
    eid: entryId,
    hk: hookId,
    src: entrySource,
    cl: mcpClient,
    st: studioId,
    mod: modality,
    iat: nowSec,
    exp: expSec,
  };

  const secret = resolveMcpBillingSecret(config);
  const token = signSignedTokenEnvelope(payload, secret, MCP_BILLING_TOKEN_FORMAT);
  const origin = config.APP_PUBLIC_ORIGIN.replace(/\/+$/, '');
  const url = `${origin}/auth/mcp-billing?t=${encodeURIComponent(token)}`;
  const placementId = buildPlacementId('mcp_http', mcpClient, studioId, modality);

  return {
    url,
    token,
    entryId,
    placementId,
    mcpClient,
    expiresAt: new Date(expSec * 1000).toISOString(),
    payload,
  };
}

export function verifyMcpBillingToken(
  token: string | null | undefined,
  config: Pick<AppConfig, 'SESSION_SECRET' | 'OIDC_CLIENT_SECRET' | 'OPENDESIGN_S2S_API_KEY'>,
  nowSeconds = Math.floor(Date.now() / 1000),
): McpBillingTokenPayload | null {
  const secret = resolveMcpBillingSecret(config);
  const decoded = verifySignedTokenEnvelope(token, secret, MCP_BILLING_TOKEN_FORMAT);
  if (!decoded) return null;
  if (decoded.v !== 1) return null;
  if (typeof decoded.uid !== 'string' || !decoded.uid) return null;
  if (typeof decoded.wid !== 'string' || !decoded.wid) return null;
  if (decoded.k !== 'topup' && decoded.k !== 'upgrade') return null;
  if (typeof decoded.eid !== 'string' || !decoded.eid) return null;
  if (typeof decoded.exp !== 'number' || !Number.isFinite(decoded.exp) || decoded.exp < nowSeconds) {
    return null;
  }
  if (typeof decoded.iat !== 'number' || !Number.isFinite(decoded.iat)) return null;
  if (typeof decoded.cl !== 'string' || typeof decoded.st !== 'string') return null;
  return decoded as unknown as McpBillingTokenPayload;
}

/**
 * Stores the signed HMAC billing token in Redis (or in-memory auth cache) under a compact
 * 13-character short code (`s_<11 base64url chars>`, 64-bit entropy) with the same 15-minute TTL,
 * returning a ~59-character single-line URL suitable for terminal CLI clients.
 * If no cache is wired or the cache write fails, transparently falls back to the stateless
 * signed token URL so checkout walls never break.
 */
export async function shortenMcpBillingToken(
  token: string,
  origin: string,
  cache?: Pick<AuthKeyValueCache, 'set'>,
  ttlSeconds = MCP_BILLING_TOKEN_TTL_SECONDS,
): Promise<{ readonly url: string; readonly shortCode?: string }> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const fallbackUrl = `${cleanOrigin}/auth/mcp-billing?t=${encodeURIComponent(token)}`;
  if (!cache) {
    return { url: fallbackUrl };
  }
  const shortCode = `${MCP_BILLING_SHORT_CODE_PREFIX}${randomBytes(8).toString('base64url')}`;
  try {
    await cache.set(mcpBillingShortCodeCacheKey(shortCode), token, ttlSeconds);
    return {
      url: `${cleanOrigin}/auth/mcp-billing?t=${shortCode}`,
      shortCode,
    };
  } catch {
    return { url: fallbackUrl };
  }
}

/**
 * Resolves either a Redis-backed short code (`s_...`) or a stateless HMAC token (`om_mb_...`).
 * Short codes store the signed HMAC token in cache and STILL pass through `verifyMcpBillingToken`,
 * guaranteeing signature integrity and TTL enforcement even if cache storage drifts.
 */
export async function resolveMcpBillingToken(
  rawToken: string | null | undefined,
  config: Pick<AppConfig, 'SESSION_SECRET' | 'OIDC_CLIENT_SECRET' | 'OPENDESIGN_S2S_API_KEY'>,
  cache?: Pick<AuthKeyValueCache, 'get'>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<McpBillingTokenPayload | null> {
  if (!rawToken) return null;
  if (isMcpBillingShortCode(rawToken)) {
    if (!cache) return null;
    const storedToken = await cache.get(mcpBillingShortCodeCacheKey(rawToken)).catch(() => null);
    if (!storedToken) return null;
    return verifyMcpBillingToken(storedToken, config, nowSeconds);
  }
  return verifyMcpBillingToken(rawToken, config, nowSeconds);
}

/**
 * Resolves the console dashboard URL from a verified MCP billing token.
 * Always includes full AMR-required attribution (`od_origin`, `od_entry_id`, `od_entry_source`,
 * `od_entry_at`, `od_placement_id`) so `open-design-attribution.ts` never drops attribution,
 * plus `rechargeAmount` / `plan` / `workspaceId` / `od_mcp_client` for zero-friction checkout.
 */
export function resolveMcpBillingDestination(
  payload: McpBillingTokenPayload,
  product: ProductId = 'opengame',
  consoleUrl?: string,
): {
  /** Path + query suitable for `/auth/upgrade-handoff?targetPath=...` when browser session exists. */
  handoffTargetPath: string;
  /** Full attributed destination URL when opening directly without a local Cloud session cookie. */
  directUrl: string;
  /** Placement ID (`mcp_http__<client>__<studio>__<modality>`). */
  placementId: string;
} {
  const nowIso = new Date(payload.iat * 1000).toISOString();
  const target = payload.k === 'upgrade' ? 'd' : 'r';
  const baseUrl = new URL(
    directAttributedBillingUrl(
      {
        target,
        entryId: payload.eid,
        product,
        channel: 'mcp_http',
        host: payload.cl,
        touchpoint: payload.src,
        studioId: payload.st,
        modality: payload.mod,
      },
      nowIso,
    ),
  );

  if (consoleUrl) {
    const dashboard = new URL(consoleUrl);
    baseUrl.host = dashboard.host;
    baseUrl.protocol = dashboard.protocol;
    baseUrl.pathname = dashboard.pathname.replace(/\/+$/, '') + '/dashboard';
  }
  if (payload.ewid) baseUrl.searchParams.set('workspaceId', payload.ewid);

  // Add V2 context & deep-link parameters accepted by AMR web & checkout sessions
  baseUrl.searchParams.set('surface', 'external_mcp');
  baseUrl.searchParams.set('hook_id', payload.hk);
  baseUrl.searchParams.set('entry_id', payload.eid);
  baseUrl.searchParams.set('studio', payload.st);
  baseUrl.searchParams.set('od_mcp_client', payload.cl);

  if (payload.k === 'topup') {
    baseUrl.searchParams.set('rechargeAmount', String(normalizeTopupAmount(payload.amt)));
  } else if (payload.plan) {
    baseUrl.searchParams.set('plan', payload.plan);
    baseUrl.searchParams.set('interval', payload.iv === 'year' ? 'year' : 'month');
  }

  const placementId = baseUrl.searchParams.get('od_placement_id') ?? buildPlacementId('mcp_http', payload.cl, payload.st, payload.mod);

  const handoffTargetPath = `/dashboard${baseUrl.search}`;

  return {
    handoffTargetPath,
    directUrl: baseUrl.toString(),
    placementId,
  };
}

// ---------------------------------------------------------------------------
// Structured Billing Card Builder (Human-readable + Machine-readable)
// ---------------------------------------------------------------------------

function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

export interface BuildMcpBillingGuidanceInput {
  readonly config: Pick<AppConfig, 'APP_PUBLIC_ORIGIN' | 'SESSION_SECRET' | 'OIDC_CLIENT_SECRET' | 'OPENDESIGN_S2S_API_KEY'>;
  readonly auth: AuthContext;
  readonly reason: McpBillingReason;
  readonly billing: GatewayBillingSummary | null;
  readonly mcpClient?: string | null;
  readonly studioId?: string | null;
  readonly modality?: string | null;
  readonly estimatedCostUsd?: number;
  readonly preferredKind?: McpBillingTargetKind;
  readonly preferredAmountUsd?: number;
  readonly preferredPlan?: McpBillingPlanTier;
  readonly entryId?: string;
  readonly locale?: string | null;
}

function prepareMcpBillingContext(input: BuildMcpBillingGuidanceInput) {
  const locale = normalizeMcpBillingLocale(input.locale);
  const modality = normalizeModalitySegment(input.modality);
  const currentPlan = input.billing?.plan ?? 'unknown';
  const mediaEntitlement = input.billing?.mediaEntitlement ?? 'unknown';
  const parsedBalance =
    input.billing?.balanceUsd !== null && input.billing?.balanceUsd !== undefined
      ? Number(input.billing.balanceUsd)
      : NaN;
  const currentBalanceUsd = Number.isFinite(parsedBalance) ? Math.max(0, Number(parsedBalance.toFixed(4))) : null;

  const estimatedCostUsd = estimateTaskCostUsd(modality, input.estimatedCostUsd);
  const shortfallUsd =
    currentBalanceUsd !== null
      ? Math.max(0, Number((estimatedCostUsd - currentBalanceUsd).toFixed(4)))
      : estimatedCostUsd;

  const billingInterval: 'month' | 'year' = input.billing?.billingInterval === 'year' ? 'year' : 'month';
  const isYearlyPaid = billingInterval === 'year' && mediaEntitlement !== 'not-included';
  const nextUpgradePlan = resolveNextUpgradePlan(
    currentPlan,
    input.preferredKind === 'upgrade' ? input.preferredPlan : undefined,
    mediaEntitlement,
  );
  const recommendedKind: McpBillingTargetKind =
    input.preferredKind === 'topup' ||
    !nextUpgradePlan ||
    (isYearlyPaid && input.preferredKind !== 'upgrade')
      ? 'topup'
      : 'upgrade';
  const recommendedAmountUsd = normalizeTopupAmount(input.preferredKind === 'topup' ? input.preferredAmountUsd : 10);
  const recommendedPlan: McpBillingPlanTier = nextUpgradePlan ?? 'max';
  const showUpgradeOption = recommendedKind === 'upgrade' || nextUpgradePlan !== null;

  const hookId: McpBillingHookId =
    input.reason === 'proactive_checkout'
      ? recommendedKind === 'upgrade' ? 'plan_tier_gate' : 'recharge_prompt'
      : input.reason === 'tier_model_not_entitled' ? 'plan_tier_gate' : 'insufficient_balance_gate';
  const sourcePlan = currentPlan.trim().toLowerCase();
  const upgradeSource: McpBillingEntrySource =
    sourcePlan === 'go' || sourcePlan === 'plus' || sourcePlan === 'pro'
      ? `agent_media_upgrade_${sourcePlan}`
      : 'agent_media_upgrade_free';
  const entrySource: McpBillingEntrySource = recommendedKind === 'upgrade' ? upgradeSource : 'agent_media_balance_low';

  const sharedEntryId = input.entryId ?? randomUUID();

  const topupLink = mintMcpBillingShortlink(input.config, input.auth, {
    kind: 'topup',
    amountUsd: recommendedAmountUsd,
    entryId: sharedEntryId,
    hookId: recommendedKind === 'topup' ? hookId : 'recharge_prompt',
    entrySource: 'agent_media_balance_low',
    mcpClient: input.mcpClient,
    studioId: input.studioId,
    modality,
  });

  const upgradeLink = mintMcpBillingShortlink(input.config, input.auth, {
    kind: 'upgrade',
    plan: recommendedPlan,
    billingInterval,
    entryId: sharedEntryId,
    hookId: recommendedKind === 'upgrade' ? hookId : 'plan_tier_gate',
    entrySource: upgradeSource,
    mcpClient: input.mcpClient,
    studioId: input.studioId,
    modality,
  });

  return {
    locale,
    reason: input.reason,
    modality,
    currentPlan,
    billingInterval,
    mediaEntitlement,
    currentBalanceUsd,
    estimatedCostUsd,
    shortfallUsd,
    recommendedKind,
    recommendedAmountUsd,
    recommendedPlan,
    showUpgradeOption,
    hookId,
    entrySource,
    sharedEntryId,
    topupLink,
    upgradeLink,
  };
}

function renderLocalizedBillingCard(params: {
  readonly locale: McpBillingLocale;
  readonly reason: McpBillingReason;
  readonly currentPlan: string;
  readonly modality: MonetizationModality;
  readonly currentBalanceUsd: number | null;
  readonly estimatedCostUsd: number;
  readonly shortfallUsd: number | null;
  readonly recommendedKind: McpBillingTargetKind;
  readonly recommendedAmountUsd: 10 | 20 | 50;
  readonly recommendedPlanLabel: string;
  readonly showUpgradeOption: boolean;
  readonly primaryUrl: string;
  readonly topupUrl: string;
  readonly upgradeUrl: string;
}): string {
  const { locale } = params;
  const balText =
    params.currentBalanceUsd !== null
      ? formatUsd(params.currentBalanceUsd)
      : locale === 'zh'
        ? '暂不可用'
        : locale === 'ja'
          ? '取得不可'
          : locale === 'ko'
            ? '확인 불가'
            : 'Unavailable';
  const estText = `~${formatUsd(params.estimatedCostUsd)}`;
  const shortText =
    params.shortfallUsd !== null
      ? formatUsd(params.shortfallUsd)
      : estText;

  if (locale === 'zh') {
    const title =
      params.recommendedKind === 'upgrade' && params.reason === 'tier_model_not_entitled'
        ? 'OpenDesign — 需要升级套餐以使用多模态生成'
        : params.reason === 'billing_past_due'
          ? 'OpenDesign — 账单待处理'
          : params.reason === 'proactive_checkout'
            ? 'OpenDesign — 支付链接已就绪'
            : 'OpenDesign — 余额不足';
    const primaryLine =
      params.recommendedKind === 'upgrade'
        ? `👉 **[查看定价并开通 ${params.recommendedPlanLabel} →](${params.primaryUrl})**（15 分钟有效）`
        : `👉 **[立即充值 $${params.recommendedAmountUsd} 余额 →](${params.primaryUrl})**（按量付费 · 15 分钟有效）`;
    const secondaryNote =
      params.recommendedKind === 'upgrade'
        ? `_也可以[充值 $${params.recommendedAmountUsd} 按量余额](${params.topupUrl})。_`
        : params.showUpgradeOption
          ? `_需要更高月度额度？也可以[查看定价升级至 ${params.recommendedPlanLabel}](${params.upgradeUrl})。_`
          : '';
    return [
      `**${title}**`,
      `- **当前余额**：${balText}（\`${params.currentPlan}\`）· **本次预计消耗**：${estText}（\`${params.modality}\`）· **还差**：${shortText}`,
      `- ${primaryLine}`,
      '',
      `付款后回复我继续生成。`,
      ...(secondaryNote ? ['', secondaryNote] : []),
    ].join('\n');
  }

  if (locale === 'ja') {
    const title =
      params.recommendedKind === 'upgrade' && params.reason === 'tier_model_not_entitled'
        ? 'OpenDesign — プランのアップグレードが必要です'
        : params.reason === 'billing_past_due'
          ? 'OpenDesign — お支払いの確認が必要です'
          : params.reason === 'proactive_checkout'
            ? 'OpenDesign — 決済リンクの準備ができました'
            : 'OpenDesign — 残高不足';
    const primaryLine =
      params.recommendedKind === 'upgrade'
        ? `👉 **[料金プランを見て ${params.recommendedPlanLabel} にアップグレード →](${params.primaryUrl})**（15分間有効）`
        : `👉 **[$${params.recommendedAmountUsd} 残高をチャージ →](${params.primaryUrl})**（従量課金・15分間有効）`;
    const secondaryNote =
      params.recommendedKind === 'upgrade'
        ? `_従量課金をご希望の場合は [$${params.recommendedAmountUsd} をチャージ](${params.topupUrl}) できます。_`
        : params.showUpgradeOption
          ? `_月間枠を増やしたい場合は [${params.recommendedPlanLabel} へアップグレード](${params.upgradeUrl}) も可能です。_`
          : '';
    return [
      `**${title}**`,
      `- **残高**: ${balText}（\`${params.currentPlan}\`）· **想定消費**: ${estText}（\`${params.modality}\`）· **不足分**: ${shortText}`,
      `- ${primaryLine}`,
      '',
      `現在の OpenDesign ワークスペースに直接反映されます。決済完了後に返信してください。`,
      ...(secondaryNote ? ['', secondaryNote] : []),
    ].join('\n');
  }

  if (locale === 'ko') {
    const title =
      params.recommendedKind === 'upgrade' && params.reason === 'tier_model_not_entitled'
        ? 'OpenDesign — 플랜 업그레이드가 필요합니다'
        : params.reason === 'billing_past_due'
          ? 'OpenDesign — 결제 확인이 필요합니다'
          : params.reason === 'proactive_checkout'
            ? 'OpenDesign — 결제 링크가 준비되었습니다'
            : 'OpenDesign — 잔액 부족';
    const primaryLine =
      params.recommendedKind === 'upgrade'
        ? `👉 **[요금제 보기 및 ${params.recommendedPlanLabel} 업그레이드 →](${params.primaryUrl})** (15분 유효)`
        : `👉 **[$${params.recommendedAmountUsd} 잔액 충전 →](${params.primaryUrl})** (종량제 · 15분 유효)`;
    const secondaryNote =
      params.recommendedKind === 'upgrade'
        ? `_또는 [$${params.recommendedAmountUsd} 종량제 충전](${params.topupUrl})도 가능합니다._`
        : params.showUpgradeOption
          ? `_더 많은 월간 한도가 필요하면 [${params.recommendedPlanLabel} 플랜으로 업그레이드](${params.upgradeUrl})할 수도 있습니다._`
          : '';
    return [
      `**${title}**`,
      `- **잔액**: ${balText} (\`${params.currentPlan}\`) · **예상 비용**: ${estText} (\`${params.modality}\`) · **부족분**: ${shortText}`,
      `- ${primaryLine}`,
      '',
      `현재 OpenDesign 워크스페이스에 자동 적용됩니다. 결제 완료 후 답변해 주세요.`,
      ...(secondaryNote ? ['', secondaryNote] : []),
    ].join('\n');
  }

  // Default: English
  const title =
    params.recommendedKind === 'upgrade' && params.reason === 'tier_model_not_entitled'
      ? 'OpenDesign — Plan Upgrade Required'
      : params.reason === 'billing_past_due'
        ? 'OpenDesign — Payment Attention Required'
        : params.reason === 'proactive_checkout'
          ? 'OpenDesign — Checkout Ready'
          : 'OpenDesign — Insufficient Balance';
  const primaryLine =
    params.recommendedKind === 'upgrade'
      ? `👉 **[View Pricing & Upgrade to ${params.recommendedPlanLabel} →](${params.primaryUrl})** (15m link)`
      : `👉 **[Top up $${params.recommendedAmountUsd} Balance →](${params.primaryUrl})** (pay-as-you-go · 15m link)`;
  const secondaryNote =
    params.recommendedKind === 'upgrade'
      ? `_Prefer pay-as-you-go? You can also [top up $${params.recommendedAmountUsd} balance](${params.topupUrl})._`
      : params.showUpgradeOption
        ? `_Need higher monthly allowance? You can also [view pricing & upgrade to ${params.recommendedPlanLabel}](${params.upgradeUrl})._`
        : '';

  return [
    `**${title}**`,
    `- **Balance**: ${balText} (\`${params.currentPlan}\`) · **Est. cost**: ${estText} (\`${params.modality}\`) · **Shortfall**: ${shortText}`,
    `- ${primaryLine}`,
    '',
    `Reply to continue once paid.`,
    ...(secondaryNote ? ['', secondaryNote] : []),
  ].join('\n');
}

function assembleMcpBillingGuidance(
  ctx: ReturnType<typeof prepareMcpBillingContext>,
  topupUrl: string,
  upgradeUrl: string,
): McpBillingGuidance {
  const primary = ctx.recommendedKind === 'upgrade' ? ctx.upgradeLink : ctx.topupLink;
  const primaryUrl = ctx.recommendedKind === 'upgrade' ? upgradeUrl : topupUrl;

  const recommendedPlanOption =
    MCP_PLAN_OPTIONS.find((item) => item.plan === ctx.recommendedPlan) ?? MCP_PLAN_OPTIONS[0]!;
  const tierName =
    recommendedPlanOption.plan === 'max' ? 'Max' : recommendedPlanOption.plan === 'pro' ? 'Pro' : 'Plus';
  const recommendedPlanLabel =
    ctx.billingInterval === 'year'
      ? ctx.locale === 'zh'
        ? `${tierName}（年付）`
        : ctx.locale === 'ja'
          ? `${tierName}（年額）`
          : ctx.locale === 'ko'
            ? `${tierName} (연간)`
            : `${tierName} (Yearly)`
      : recommendedPlanOption.label;

  const secondaryInstruction =
    ctx.recommendedKind === 'upgrade'
      ? `optionally mention the $${ctx.recommendedAmountUsd} pay-as-you-go balance top-up (${topupUrl}) only in a short final note`
      : ctx.showUpgradeOption
        ? `optionally mention upgrading to ${recommendedPlanLabel} (${upgradeUrl}) lightly at the end as a secondary option`
        : 'do not suggest a plan upgrade because the user is already on a high/top tier or their plan tier cannot be upgraded further';

  const instruction =
    ctx.recommendedKind === 'upgrade'
      ? `Reply in the user's current conversation language (e.g. Chinese, English, Japanese, Korean, etc.). Quote USD amounts directly, lead with the upgrade to ${recommendedPlanLabel} link (${primaryUrl}) prominently, ${secondaryInstruction}, and preserve every URL verbatim without modifying query parameters. Once payment completes, call get_balance_and_plans or retry the generation.`
      : `Reply in the user's current conversation language (e.g. Chinese, English, Japanese, Korean, etc.). Quote USD balance and estimated task cost directly, present the primary $${ctx.recommendedAmountUsd} top-up link (${primaryUrl}) prominently (Alipay / WeChat Pay / Card supported), ${secondaryInstruction}, and preserve every URL verbatim without modifying query parameters. Once payment completes, retry the original request.`;

  const cardText = renderLocalizedBillingCard({
    locale: ctx.locale,
    reason: ctx.reason,
    currentPlan: ctx.currentPlan,
    modality: ctx.modality,
    currentBalanceUsd: ctx.currentBalanceUsd,
    estimatedCostUsd: ctx.estimatedCostUsd,
    shortfallUsd: ctx.shortfallUsd,
    recommendedKind: ctx.recommendedKind,
    recommendedAmountUsd: ctx.recommendedAmountUsd,
    recommendedPlanLabel,
    showUpgradeOption: ctx.showUpgradeOption,
    primaryUrl,
    topupUrl,
    upgradeUrl,
  });

  return {
    reason: ctx.reason,
    currentPlan: ctx.currentPlan,
    mediaEntitlement: ctx.mediaEntitlement,
    currentBalanceUsd: ctx.currentBalanceUsd,
    estimatedCostUsd: ctx.estimatedCostUsd,
    shortfallUsd: ctx.shortfallUsd,
    recommendedKind: ctx.recommendedKind,
    ...(ctx.recommendedKind === 'topup' ? { recommendedAmountUsd: ctx.recommendedAmountUsd } : { recommendedPlan: ctx.recommendedPlan }),
    checkoutUrl: primaryUrl,
    topupUrl,
    ...(ctx.showUpgradeOption ? { upgradeUrl } : {}),
    entryId: ctx.sharedEntryId,
    hookId: ctx.hookId,
    entrySource: ctx.entrySource,
    placementId: primary.placementId,
    mcpClient: primary.mcpClient,
    expiresAt: primary.expiresAt,
    instruction,
    cardText,
  };
}

export function buildMcpBillingGuidance(input: BuildMcpBillingGuidanceInput): McpBillingGuidance {
  const ctx = prepareMcpBillingContext(input);
  return assembleMcpBillingGuidance(ctx, ctx.topupLink.url, ctx.upgradeLink.url);
}

/**
 * Async variant that shortens both checkout URLs via Redis / AuthKeyValueCache (`?t=s_...`, ~59 chars)
 * while automatically falling back to the stateless signed URL if cache is omitted or unavailable.
 */
export async function buildMcpBillingGuidanceAsync(
  input: BuildMcpBillingGuidanceInput & { readonly cache?: Pick<AuthKeyValueCache, 'set'> },
): Promise<McpBillingGuidance> {
  const ctx = prepareMcpBillingContext(input);
  if (!input.cache) {
    return assembleMcpBillingGuidance(ctx, ctx.topupLink.url, ctx.upgradeLink.url);
  }
  const [shortTopup, shortUpgrade] = await Promise.all([
    shortenMcpBillingToken(ctx.topupLink.token, input.config.APP_PUBLIC_ORIGIN, input.cache),
    ctx.showUpgradeOption
      ? shortenMcpBillingToken(ctx.upgradeLink.token, input.config.APP_PUBLIC_ORIGIN, input.cache)
      : null,
  ]);
  return assembleMcpBillingGuidance(ctx, shortTopup.url, shortUpgrade?.url ?? ctx.upgradeLink.url);
}
