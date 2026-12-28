import { assetUseTool } from '../../shared/cloud-asset-tools.ts';
import { mediaWorkbench } from '../../shared/media-workbench.ts';
import type { AuthContext } from '../contracts/auth.ts';

/**
 * Only a signed-in browser submitting a direct, project-free Studio generation
 * can ask for this rollout. The normal permission, pricing, workspace and
 * model checks apply regardless of the UI hint or the rollout decision.
 */
export function isDirectMediaWorkbench(
  auth: AuthContext,
  tool: string,
  body: { channel?: unknown; mediaWorkbench?: unknown; arguments?: unknown },
): boolean {
  if (auth.entry !== 'web' || auth.authMethod !== 'session_cookie' || auth.pilotTurn
    || tool !== assetUseTool.name || body.channel !== 'gui') return false;
  if (!body.arguments || typeof body.arguments !== 'object' || Array.isArray(body.arguments)) return false;
  const input = body.arguments as Record<string, unknown>;
  return input.action === 'generate' && !!mediaWorkbench(body.mediaWorkbench, input.modality)
    && typeof input.requestId === 'string' && !!input.requestId.trim()
    && input.projectId == null && input.gameId == null && input.chatId == null && input.turnId == null
    && input.studio == null && input.workType == null;
}
