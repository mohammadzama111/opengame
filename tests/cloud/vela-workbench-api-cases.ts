import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { SESSION_COOKIE_NAME, createBrowserSession } from '../../src/auth/index.ts';
import { AmrIdentityClient } from '../../src/auth/amr-identity.ts';
import { phaseOneCallPath } from '../../gateway/account-paths.ts';
import type { createApiFixture as createFixture } from './api-integration.test.ts';

export function registerVelaWorkbenchCases(createApiFixture: typeof createFixture) {
  for (const unified of [true, false]) {
    it(`Vela workbench routing pins only unified cloud jobs (unified=${unified})`, async () => {
      const authUserId = randomUUID(), appUserId = randomUUID(), externalWorkspaceId = randomUUID();
      const workspaceMemberId = randomUUID();
      const amrIdentity = new AmrIdentityClient({
        apiUrl: 'https://example.test', internalToken: randomUUID(),
        fetcher: async () => Response.json({
          active: true, status: 'active', authUserId, appUserId, email: 'user@example.test', name: 'User', image: null,
          workspace: {
            workspaceId: externalWorkspaceId, workspaceMemberId, workspaceName: 'Personal',
            workspaceType: 'personal', role: 'owner', lifecycleState: 'active', effectiveWriteAccess: 'writable',
          },
        }),
      });
      const { app, authStore, pgClient, gateway, enqueued, config } = createApiFixture({
        config: {
          AUTH_MODE: 'oidc', APP_DEPLOYMENT_MODE: 'cloud', APP_PRODUCT: 'opengame',
          ...(unified ? { OPENDESIGN_INTERNAL_BASE_URL: 'https://design.example.test',
            OPENDESIGN_SUPERAGENT_SERVICE_TOKEN: randomUUID() } : {}),
        },
        deps: { amrIdentity },
      });
      const membership = await authStore.projectAmrUserAndWorkspace({
        appUserId, oidcSub: authUserId, email: 'user@example.test', displayName: 'User',
        avatarUrl: null, externalWorkspaceId, workspaceName: 'Personal', role: 'owner',
      });
      const session = await createBrowserSession(authStore, { userId: membership.user.id, workspaceId: membership.workspace.id });
      let enabled = true, reads = 0;
      Object.assign(gateway, {
        async resolveMediaSdk(ctx: { externalWorkspaceId: string; amrWorkspaceMemberId: string }) {
          assert.equal(ctx.externalWorkspaceId, externalWorkspaceId);
          assert.equal(ctx.amrWorkspaceMemberId, workspaceMemberId);
          reads++;
          return enabled;
        },
      });
      const submit = async (mediaWorkbench: string | undefined, modality: string, requestId = randomUUID()) => {
        const response = await app.request(phaseOneCallPath, {
          method: 'POST', headers: { Origin: config.APP_PUBLIC_ORIGIN, Cookie: `${SESSION_COOKIE_NAME}=${session.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'openmotion_assets_use', channel: 'gui', mediaWorkbench, arguments: {
            action: 'generate', modality, model: `opendesign:mock-${modality === 'audio' ? 'music' : modality}-1`,
            prompt: 'Ocean waves', requestId,
          } }),
        });
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        const input = pgClient.rows('jobs').find(job => job.id === body.job.id)!.input_payload as Record<string, unknown>;
        return input.__velaRoute;
      };
      for (const [studio, modality] of [['design', 'image'], ['cinema', 'video'], ['sound', 'audio']]) {
        enabled = true;
        const id = randomUUID();
        assert.equal(await submit(studio, modality, id), unified ? 'sdk' : undefined);
        enabled = false;
        assert.equal(await submit(studio, modality, id), unified ? 'sdk' : undefined);
        assert.equal(await submit(studio, modality), unified ? 'legacy' : undefined);
      }
      assert.equal(await submit(undefined, 'image'), undefined);
      assert.equal(await submit('game', 'image'), undefined);
      assert.equal(await submit('cinema', 'image'), undefined);
      assert.equal(reads, unified ? 6 : 0);
      assert.equal(enqueued.filter(item => item.queue === 'media-generate').length, 9);
    });
  }
}
