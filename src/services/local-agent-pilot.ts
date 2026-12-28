import { toolTurnClient } from '../../gateway/cloud/local-tool-turn-client.ts';
import { readFile } from 'node:fs/promises';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { createPilotClient, pilotAddresses } from '../../gateway/cloud/pilot/client.ts';
import { configuredPilotSkills, serializeSessionSkillEntry } from '../../gateway/cloud/pilot/skills.ts';
import { projectMountPath } from '../../shared/agent-projects.ts';
import { runtimeEnv } from '../../shared/runtime-env.ts';
import { amrPilotAuthFromConfig, type AmrPilotGrant } from '../auth/amr-pilot-auth.ts';
import { amrPilotSession, resolveCloudPilotWriteAccess } from '../auth/cloud-pilot-session.ts';
import type { AmrIdentityClient } from '../auth/amr-identity.ts';
import { resolvePreviewTokenSecret } from '../auth/preview-token.ts';
import { signPilotTurnToken, type PilotTurnClaims } from '../auth/pilot-turn-token.ts';
import { sha256Hex, type AuthKeyValueCache, type AuthStore } from '../auth/store.ts';
import { CloudError } from '../contracts/errors.ts';
import type { Database } from '../db/client.ts';
import { authSessions } from '../db/schema/auth.ts';
import type { AppConfig } from '../infra/config.ts';
import { openSecret, sealSecret, secretBoxKey } from '../infra/secret-box.ts';
import { localSandbox, sandboxUnavailable, type SandboxSessions } from './local-agent-sandbox.ts';

type Session = { sessionId: string; grant?: AmrPilotGrant };

/**
 * Keep the server's Pilot authorization separate from the model's MCP lease and from model-turn recovery.
 * All replicas can open this short-lived record. No browser or desktop credential is kept here.
 */
export function createLocalPilot(
  db: Database, config: AppConfig, store: AuthStore, cache: AuthKeyValueCache, amrIdentity?: AmrIdentityClient,
) {
  const env = { ...runtimeEnv.source, PILOT_URLS: config.PILOT_URLS };
  const addresses = pilotAddresses(env);
  if (!addresses.length && config.NODE_ENV !== 'production' && config.AUTH_MODE === 'dev') return;
  const amr = amrPilotAuthFromConfig(config);
  const key = secretBoxKey(config.PILOT_GRANT_ENCRYPTION_KEY, config, 'dev-only-local-agent-grant-key');
  const aad = (t: PilotTurnClaims) => ['local-pilot', 1, t.workspaceId, t.userId, t.chatId, t.turnId];
  const cacheKey = (t: PilotTurnClaims) => 'local-pilot:' + sha256Hex(JSON.stringify(aad(t)));
  const save = (turn: PilotTurnClaims, value: Session) =>
    cache.set(cacheKey(turn), sealSecret(key ?? sandboxUnavailable(), JSON.stringify(value), aad(turn)), 4 * 60 * 60 + 120);
  const ticket = async (grant?: AmrPilotGrant) => {
    if (grant) return grant.token;
    if (amr || config.NODE_ENV === 'production' || config.AUTH_MODE !== 'dev') return sandboxUnavailable();
    const file = runtimeEnv.source.PILOT_TICKET_FILE?.trim();
    return (file ? (await readFile(file, 'utf8')).trim() : runtimeEnv.source.PILOT_TICKET?.trim()) || sandboxUnavailable();
  };
  const client = (grant?: AmrPilotGrant) => createPilotClient(env, { getTicket: () => ticket(grant) }, addresses) ?? sandboxUnavailable();
  async function authorize(turn: PilotTurnClaims, sessionId: string) {
    if (!amr) { await ticket(); return; }
    const [session] = await db.select({ hash: authSessions.tokenHash }).from(authSessions).where(and(
      eq(authSessions.id, sessionId), eq(authSessions.userId, turn.userId), eq(authSessions.workspaceId, turn.workspaceId),
      isNull(authSessions.revokedAt), gt(authSessions.expiresAt, sql`now()`),
    ));
    const identity = session && await amrPilotSession(session.hash, cache, store, turn).readIdentity();
    if (!identity || identity === 'unknown' || !await resolveCloudPilotWriteAccess(store, turn, { authMode: config.AUTH_MODE, amrIdentity })) {
      throw new CloudError('FORBIDDEN', 'An active writable workspace is required.', { status: 403 });
    }
    return amr.issuePilotGrant(identity);
  }
  async function release(turn: PilotTurnClaims, grant?: AmrPilotGrant) {
    if (grant && amr) await amr.revokePilotGrant(grant).catch(() => console.warn('[local-agent] Could not revoke sandbox authorization'));
    await cache.del(cacheKey(turn));
  }
  const sessions: SandboxSessions = {
    async open(turn, browserSessionId, projects) {
      const grant = await authorize(turn, browserSessionId);
      try {
        const sdk = client(grant);
        const signal = AbortSignal.timeout(20_000);
        // The existing create-session contract requires model metadata. No input or model command is sent.
        const { models } = await sdk.listModels(signal);
        const model = models.find(m => m.default) ?? models[0] ?? sandboxUnavailable();
        const skills = configuredPilotSkills();
        const { sessionId } = await sdk.createSession({
          modelProvider: model.provider, modelId: model.id, instructions: 'Cloud tools only.',
          ...(projects.length ? { projects: projects.map(({ projectId, shelfProjectId, access }) => ({ name: projectId, shelfProjectId, access })) } : {}),
          ...(skills && grant ? { skills: [serializeSessionSkillEntry(skills)] } : {}),
          ...(grant ? { mcp: { url: new URL('/mcp', config.APP_PUBLIC_ORIGIN).href } } : {}),
        }, 'local-tools-' + turn.turnId).execute(signal);
        if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,199}$/.test(sessionId)) sandboxUnavailable();
        const status = await sdk.getSession(sessionId, signal);
        const mounts = status.mounts ?? [];
        if (status.sessionId !== sessionId || mounts.length !== projects.length || projects.some(p => !mounts.some(m =>
          m.name === p.projectId && m.shelfProjectId === p.shelfProjectId && m.writable && m.path === projectMountPath(p.projectId, p.access)
        ))) sandboxUnavailable();
        await save(turn, { sessionId, grant });
        return sessions.connect(turn);
      } catch (error) {
        await release(turn, grant);
        throw error;
      }
    },
    async connect(turn) {
      const encoded = await cache.get(cacheKey(turn));
      if (!encoded || !key) return sandboxUnavailable();
      const session = JSON.parse(openSecret(key, encoded, aad(turn)).toString('utf8')) as Session;
      const { sessionId, grant } = session;
      const sdk = client(grant);
      return {
        // Pilot receives its own MCP credential for discovery. It is fenced by the same active grant.
        request: toolTurnClient(addresses, sessionId, () => ticket(grant), grant
          ? signPilotTurnToken(turn, resolvePreviewTokenSecret(config), { ttlSec: 4 * 60 * 60 }) : undefined),
        async mount({ projectId: name, shelfProjectId, access }) {
          const mounted = await sdk.mountProject(sessionId, { name, shelfProjectId, access }, AbortSignal.timeout(15_000));
          if (mounted.name !== name || mounted.shelfProjectId !== shelfProjectId || mounted.path !== projectMountPath(name, access)
            || !mounted.writable) return sandboxUnavailable();
          return mounted;
        },
        async commit() {
          return (await sdk.commitSessionMounts(sessionId, {}, AbortSignal.timeout(15_000))).revisions;
        },
        async renew() {
          if (amr && grant && Date.parse(grant.expires) - Date.now() < 90_000) {
            const renewed = await amr.renewPilotGrant(grant);
            grant.expires = renewed.expires;
            await save(turn, session);
          }
        },
        release: () => release(turn, grant),
      };
    },
  };
  return localSandbox(cache, sessions);
}
