import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Button } from 'open-design-ui-studio/button';
import {
  RiCheckLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiFlashlightLine,
  RiShieldUserLine,
} from 'open-design-ui-studio/icons';
import { useI18n } from '../i18n/I18n';
import * as tracking from './pageTracking';
import { clearActiveTemplateAttribution, setPendingAttribution, type EntryAttribution } from './entitlementAttribution';
import { saveUpgradeIntent } from './upgradeIntent';
import { trackV2ElementClicked, trackV2ElementViewedWithEntryId } from './trackingV2';
import { normalizeHookId } from '../../../tracking/v2/contract.ts';
import type { V2Area } from '../../../tracking/v2/enums.ts';
import type { CloudAccountSummary } from './cloudAccountTypes';
import { formatBalance } from './balanceFormat';
import { resolveWorkspaceBillingNotice } from './monetization/monetizationGateBus';
import { teamNonOwnerGateNoticeCopy } from './monetization/monetizationGateCopy';
import { normalizePlanTier } from './yearEndFlagships';

type McpAccountLanding = {
  hookId: 'mcp_balance_low' | 'mcp_plan_upgrade';
  entryId: string;
  placementId?: string;
};

const MCP_LANDING_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MCP_LANDING_PLACEMENT_RE = /^[A-Za-z0-9_-]{1,128}$/;

function parseMcpAccountLanding(search: string, fallbackEntryId?: string): McpAccountLanding | null {
  try {
    const params = new URLSearchParams(search);
    const rawHook = params.get('hook_id')?.trim();
    if (rawHook !== 'mcp_balance_low' && rawHook !== 'mcp_plan_upgrade') return null;
    const rawEntryId = params.get('od_entry_id')?.trim() ?? params.get('entry_id')?.trim();
    const strippedEntryId = rawEntryId?.replace(/^[a-z]+-(?=[0-9a-f]{8}-)/i, '');
    const entryId =
      strippedEntryId && MCP_LANDING_UUID_RE.test(strippedEntryId)
        ? strippedEntryId
        : (fallbackEntryId ?? tracking.newTrackingId());
    const rawPlacement = params.get('od_placement_id')?.trim();
    const placementId = rawPlacement && MCP_LANDING_PLACEMENT_RE.test(rawPlacement) ? rawPlacement : undefined;
    return {
      hookId: rawHook,
      entryId,
      ...(placementId ? { placementId } : {}),
    };
  } catch {
    // fail-open: ignore malformed query string on /account landing
    return null;
  }
}

function parseNumericBalance(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Number.parseFloat(raw.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function McpAccountRecoveryBanner({
  account,
  signedIn,
  busy,
  subscription,
  fallbackLink,
  onOpenBilling,
  onStartSignIn,
}: {
  account?: CloudAccountSummary | null;
  signedIn: boolean;
  busy: boolean;
  subscription: boolean;
  fallbackLink: ReactNode;
  onOpenBilling: (attribution: EntryAttribution, billing: 'plan' | 'recharge') => void;
  onStartSignIn: (attribution: EntryAttribution, options: { v2Area: V2Area }) => void;
}) {
  const { t } = useI18n();
  const entryIdRef = useRef<string | undefined>(undefined);
  const viewedEntryIdRef = useRef<string | undefined>(undefined);
  const initialBalanceRef = useRef<number | null>(null);
  const initialTierRef = useRef<string | null>(null);
  const locationSearch = typeof window !== 'undefined' ? window.location.search : '';
  const landing = useMemo(() => {
    entryIdRef.current ??= tracking.newTrackingId();
    return parseMcpAccountLanding(locationSearch, entryIdRef.current);
  }, [locationSearch]);

  const billingNotice = resolveWorkspaceBillingNotice(account);
  const isTeamNonOwner = signedIn && billingNotice.isTeamNonOwner;

  const numericBalance = signedIn && !account?.billingUnavailable ? parseNumericBalance(account?.balance) : null;
  const planTier = signedIn && !account?.billingUnavailable ? normalizePlanTier(account?.plan) : null;

  useEffect(() => {
    if (!landing || !signedIn || account?.billingUnavailable) return;
    if (initialBalanceRef.current === null && numericBalance !== null) {
      initialBalanceRef.current = numericBalance;
    }
    if (initialTierRef.current === null && planTier) {
      initialTierRef.current = planTier;
    }
  }, [landing, signedIn, account?.billingUnavailable, numericBalance, planTier]);

  useEffect(() => {
    if (!landing) return;
    // Clear any stale template/game/hub session context so MCP recovery URLs never mix unrelated template IDs.
    clearActiveTemplateAttribution();
    const context = {
      studioId: 'mcp',
      modality: 'all' as const,
      ...(landing.placementId ? { placementId: landing.placementId } : {}),
    };
    setPendingAttribution('sign_in', landing.hookId, landing.entryId, context);
    setPendingAttribution('subscription', landing.hookId, landing.entryId, context);
    if (viewedEntryIdRef.current === landing.entryId) return;
    viewedEntryIdRef.current = landing.entryId;
    const v2HookId = normalizeHookId(landing.hookId) ?? 'insufficient_balance_gate';
    trackV2ElementViewedWithEntryId(
      {
        page: 'account',
        area: 'entitlement_gate',
        element: 'banner',
        hook_id: v2HookId,
        entry_id: landing.entryId,
      },
      { studio: 'none', viewKey: `mcp_recovery:${landing.entryId}` },
    );
    tracking.reportEntitlementGateView('settings', landing.hookId, {
      studio_id: 'mcp',
      entry_id: landing.entryId,
    });
  }, [landing]);

  if (!landing) return null;

  const isBalanceLow = landing.hookId === 'mcp_balance_low';
  const recoveredAfterReturn = Boolean(
    signedIn
    && !isTeamNonOwner
    && !account?.billingUnavailable
    && (
      (isBalanceLow && initialBalanceRef.current !== null && numericBalance !== null && numericBalance > initialBalanceRef.current && numericBalance > 0)
      || (!isBalanceLow && initialTierRef.current !== null && (initialTierRef.current === 'free' || initialTierRef.current === 'go') && planTier && planTier !== 'free' && planTier !== 'go')
    ),
  );

  const attribution: EntryAttribution = {
    hookId: landing.hookId,
    entryId: landing.entryId,
    studioId: 'mcp',
    modality: 'all',
    ...(landing.placementId ? { placementId: landing.placementId } : {}),
  };

  const handleCta = () => {
    const v2HookId = normalizeHookId(landing.hookId) ?? 'insufficient_balance_gate';
    const billing: 'plan' | 'recharge' = isBalanceLow ? 'recharge' : 'plan';
    if (signedIn) {
      trackV2ElementClicked(
        {
          page: 'account',
          area: 'entitlement_gate',
          element: isBalanceLow ? 'recharge' : 'upgrade',
          option_value: landing.hookId,
          ...(isBalanceLow ? {} : { nav_target: 'pricing' as const }),
          hook_id: v2HookId,
          entry_id: landing.entryId,
        },
        { studio: 'none' },
      );
      tracking.reportEntitlementGateClick('settings', 'open_pricing', landing.hookId, {
        studio_id: 'mcp',
        entry_id: landing.entryId,
      });
      onOpenBilling(attribution, billing);
      return;
    }
    trackV2ElementClicked(
      {
        page: 'account',
        area: 'entitlement_gate',
        element: 'sign_in',
        option_value: landing.hookId,
        hook_id: v2HookId,
        entry_id: landing.entryId,
      },
      { studio: 'none' },
    );
    tracking.reportEntitlementGateClick('settings', 'start_sign_in', landing.hookId, {
      studio_id: 'mcp',
      entry_id: landing.entryId,
    });
    saveUpgradeIntent({ ...attribution, billing }, 'upgrade_sign_in_retry');
    onStartSignIn(attribution, { v2Area: 'entitlement_gate' });
  };

  const rawPlan = signedIn && account?.plan ? account.plan.trim() : '';
  const planLabel = rawPlan
    ? (rawPlan.toLowerCase() === 'free'
      ? t('Free plan')
      : rawPlan.charAt(0).toUpperCase() + rawPlan.slice(1))
    : null;
  const balanceLabel = signedIn && account?.balance != null && !account.billingUnavailable
    ? formatBalance(account.balance)
    : null;
  const contextMeta = [planLabel, balanceLabel].filter(Boolean).join(' · ');

  const containerStyle = recoveredAfterReturn
    ? {
        background: 'var(--od-inset)',
        border: '1px solid var(--od-brand-border)',
        padding: 'var(--od-space-16)',
      }
    : isBalanceLow
      ? {
          background: 'var(--od-inset)',
          border: '1px solid var(--od-input-warning-border)',
          padding: 'var(--od-space-16)',
        }
      : {
          background: 'var(--od-inset)',
          border: '1px solid var(--od-border)',
          padding: 'var(--od-space-16)',
        };

  const iconStyle = recoveredAfterReturn
    ? { color: 'var(--od-success)', background: 'var(--od-brand-soft)' }
    : isTeamNonOwner
      ? { color: 'var(--od-muted)', background: 'var(--od-inset)' }
      : isBalanceLow
        ? { color: 'var(--od-warning)', background: 'var(--od-warning-soft)' }
        : { color: 'var(--od-accent)', background: 'var(--od-accent-soft)' };

  return (
    <section
      className="rounded-(--od-radius-lg) flex flex-wrap items-center justify-between gap-3"
      style={containerStyle}
      role="status"
      data-testid="mcp-upgrade-handoff-banner"
      data-mcp-hook={landing.hookId}
      data-mcp-recovered={recoveredAfterReturn ? 'true' : undefined}
      data-placement-id={landing.placementId}
    >
      <div className="flex items-start gap-3 flex-1 min-w-[220px]">
        <span
          className="inline-flex items-center justify-center shrink-0 rounded-(--od-radius-md)"
          style={{ ...iconStyle, width: 32, height: 32, marginTop: 2 }}
          aria-hidden="true"
        >
          {recoveredAfterReturn
            ? <RiCheckLine size={16} />
            : isTeamNonOwner
              ? <RiShieldUserLine size={16} />
              : isBalanceLow
                ? <RiErrorWarningLine size={16} />
                : <RiFlashlightLine size={16} />}
        </span>
        <div className="om-account-models-copy">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[length:var(--od-text-heading)] font-medium text-(--od-strong)">
              {recoveredAfterReturn
                ? t('Credits ready — retry in your Agent')
                : isBalanceLow
                  ? t('Top up credits to continue MCP generation')
                  : t('Upgrade to Plus or above for multimodal MCP')}
            </h2>
            {contextMeta && (
              <span
                className="text-[length:var(--od-text-xs)] text-(--od-muted) rounded-(--od-radius-sm)"
                style={{
                  padding: '2px 8px',
                  background: 'var(--od-inset)',
                  border: '1px solid var(--od-border)',
                  fontFamily: 'var(--od-font-mono)',
                }}
              >
                {contextMeta}
              </span>
            )}
          </div>
          <p className="text-(--od-muted)" data-quiet>
            {recoveredAfterReturn
              ? t('Your account balance is ready. Switch back to your Agent and retry your generation without reconfiguring MCP.')
              : isTeamNonOwner
                ? teamNonOwnerGateNoticeCopy(billingNotice.workspaceName, false, t)
                : isBalanceLow
                  ? t('Your OpenDesign balance or plan quota ran out during an MCP media request. Top up or upgrade your plan, then retry in your Agent.')
                  : t('Your current plan does not include this multimodal model. Upgrade to Plus or above, then retry in your Agent.')}
          </p>
        </div>
      </div>
      {!isTeamNonOwner && !recoveredAfterReturn && (
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="primary" type="button" data-primary
            data-testid="mcp-upgrade-handoff-cta"
            disabled={busy}
            onClick={handleCta}
          >
            <RiFlashlightLine size={15} />
            {signedIn
              ? (isBalanceLow ? t('Top up or upgrade') : t('Upgrade plan'))
              : (isBalanceLow ? t('Sign in to top up or upgrade') : t('Sign in to upgrade'))}
            <RiExternalLinkLine size={15} />
          </Button>
          {!subscription && fallbackLink}
        </div>
      )}
    </section>
  );
}
