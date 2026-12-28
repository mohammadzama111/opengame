import type { Redis } from 'ioredis';
import { Counter } from 'prom-client';
import type { LocalEngine, LocalTurn } from '../../shared/local-agent-turn.ts';
import type { AppConfig } from '../infra/config.ts';
import { METRIC_NAME_PREFIX, metricsRegistry } from '../observability/metrics.ts';

const turns = new Counter({
  name: METRIC_NAME_PREFIX + 'local_agent_turns_total', help: 'Client-owned turn lifecycle by engine.',
  labelNames: ['engine', 'state', 'reason'], registers: [metricsRegistry],
});
const seconds = new Counter({
  name: METRIC_NAME_PREFIX + 'local_agent_sandbox_seconds_total', help: 'Pilot-reported sandbox occupancy.',
  labelNames: ['engine'], registers: [metricsRegistry],
});

export function trackLocalTurn(turn: LocalTurn, failure?: string) {
  const reason = turn.status === 'interrupted' ? 'disconnected' : turn.status !== 'failed' ? 'none'
    : /SANDBOX_LIMIT/.test(failure ?? '') ? 'sandbox_limit'
    : /QUOTA|RATE_LIMIT/.test(failure ?? '') ? 'subscription'
    : /AUTH|SIGN_IN/.test(failure ?? '') ? 'authentication'
    : /NETWORK|TIMEOUT/.test(failure ?? '') ? 'network' : 'execution';
  turns.inc({ engine: turn.engine, state: turn.status === 'running' ? 'started' : turn.status, reason });
}

export const dailyLimitMessage = 'LOCAL_SANDBOX_LIMIT: Daily cloud sandbox time exhausted. Saved changes are preserved. Try again after 00:00 UTC.';

// Pilot reports cumulative occupancy. A retry or an older observation from another replica must add zero.
// The per-turn high-water mark crosses UTC midnight. Both keys share a Redis Cluster slot.
const account = `
local last = tonumber(redis.call('GET', KEYS[2]) or '0')
local observed = tonumber(ARGV[1])
local delta = math.max(0, observed - last)
if delta > 0 then
  redis.call('SET', KEYS[2], observed, 'EX', 172800)
  redis.call('INCRBY', KEYS[1], math.min(delta, tonumber(ARGV[2])))
  redis.call('EXPIRE', KEYS[1], 172800)
end
return {tonumber(redis.call('GET', KEYS[1]) or '0'), delta}
`;
export function localAgentUsage(redis: Pick<Redis, 'eval'> | undefined, config: AppConfig) {
  return async (userId: string, engine: LocalEngine, turnId: string, observedMs = 0, now = Date.now()) => {
    if (!redis) return config.NODE_ENV !== 'production';
    const date = new Date(now).toISOString().slice(0, 10);
    const prefix = 'local-sandbox:{' + userId + '}:';
    const [total, delta] = await redis.eval(account, 2, prefix + date, prefix + turnId, observedMs, now % 86_400_000) as [number, number];
    if (delta > 0) seconds.inc({ engine }, delta / 1000);
    return total < config.APP_LOCAL_AGENT_DAILY_SANDBOX_SECONDS * 1000;
  };
}
