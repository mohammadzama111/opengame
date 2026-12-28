import { setTimeout as pause } from 'node:timers/promises';
import { CloudError } from '../../src/contracts/errors.ts';

type Request =
  | [path: '/tool-turns', body: { requestId: string }]
  | [path: `/tool-turns/${string}/calls`, body: { callId: string; name: string; arguments: Record<string, unknown> }]
  | [path: `/tool-turns/${string}/calls/${string}`]
  | [path: `/tool-turns/${string}/renew`, body: Record<string, never>]
  | [path: `/tool-turns/${string}/finish`, body: { outcome: 'completed' | 'cancelled' | 'failed' }];

/** The installed SDK handles sessions and mounts. These session-relative operations are the tool-only extension. */
export function toolTurnClient(addresses: string[], sessionId: string, ticket: () => Promise<string>, mcpToken?: string) {
  const base = '/v1/sessions/' + encodeURIComponent(sessionId);
  return async (...[path, body]: Request): Promise<unknown> => {
    const data = path === '/tool-turns' && mcpToken ? { ...body, mcpToken } : body;
    // Pilot waits up to ten seconds for admission and finalization. Rejoin the same operation on a 503.
    const attempts = path === '/tool-turns' || path.endsWith('/finish') ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const address = addresses[attempt % addresses.length];
      if (!address) break;
      if (attempt) await pause(150);
      const authorization = 'Bearer ' + await ticket();
      try {
        const response = await fetch(address.replace(/\/+$/, '') + base + path, {
          method: data ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(13_000),
          headers: { Authorization: authorization, 'Content-Type': 'application/json' },
          ...(data ? { body: JSON.stringify(data) } : {}),
        });
        if (response.ok) return await response.json();
        await response.body?.cancel();
        if (response.status === 409) throw new CloudError('REQUEST_ID_CONFLICT', 'Cloud tool request conflicted.', { status: 409 });
        if (response.status === 404 && !data) throw new CloudError('NOT_FOUND', 'Cloud tool call not found.', { status: 404 });
        if (response.status !== 503) break;
      } catch (error) {
        if (error instanceof CloudError) throw error;
        if (attempt + 1 === attempts) break;
      }
    }
    throw new CloudError('SERVICE_UNAVAILABLE', 'Cloud tool unavailable. Retry with the same request ID.', { status: 503, retryable: true });
  };
}
