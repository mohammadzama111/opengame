import { scopedSandboxArgs } from './local-agent-paths.ts';
import { apiUrl } from '../../shared/api-paths.ts';
import { externalMediaTools } from '../../shared/external-media-mcp.ts';
import { LOCAL_TURN_PREFIX } from '../../shared/local-agent-turn.ts';
import { AGENT_PROJECT_STUDIOS, isMountableProjectId } from '../../shared/agent-projects.ts';
import { sandboxUnavailable, type LocalSandbox, type SandboxProject } from './local-agent-sandbox.ts';
import type { projectStorage } from './local-project-storage.ts';
import { designRoutes } from '../../shared/design-project.ts';
import type { StudioId } from '../../shared/agent-projects.ts';
import type { SuperAgentArtifact, SuperAgentChat } from '../../shared/super-agent.ts';
import type { AuthContext } from '../contracts/auth.ts';
import { hasMinRole, hasScope, isWorkspaceWritable } from '../contracts/auth.ts';
import { CloudError } from '../contracts/errors.ts';
import type { Database } from '../db/client.ts';
import type { McpToolCallResponse } from '../mcp/tool-dispatcher.ts';
import { createPgChatProjectStores } from './agent-chat-projects.ts';
import { createPgConversationStores } from './agent-conversations.ts';

type Data = Record<string, unknown>;
export type ProjectTurn = { workspaceId: string; userId: string; chatId: string; turnId: string };
export type SavedProject = {
  studio: StudioId; projectId: string; revision: string; title?: string; versionId?: string;
  sessionId?: string; previewUrl?: string; scenario?: string; entry?: string; shelfProjectId?: string;
};

export function presentLocalProject(chat: SuperAgentChat, saved: SavedProject) {
  const { studio, projectId, revision, versionId, sessionId, previewUrl, scenario, entry } = saved;
  const id = studio + ':' + projectId;
  const previous = chat.artifacts.find(a => a.id === id);
  const now = Date.now();
  const artifact: SuperAgentArtifact = {
    ...previous, id, kind: `${studio}-project`, projectId, revision, versionId,
    title: saved.title ?? previous?.title ?? projectId, createdAt: previous?.createdAt ?? now, updatedAt: now, presentedAt: now,
    ...(studio === 'motion' ? { sessionId, previewUrl } : studio === 'design'
      ? { scenario, entry, url: designRoutes.raw(projectId, entry ?? 'index.html') + '?rev=' + encodeURIComponent(revision) }
      : { playableRevision: revision, buildPhase: 'playable_preview',
        url: apiUrl('games/' + encodeURIComponent(projectId) + '/play/index.html?revision=' + encodeURIComponent(revision)) }),
  };
  if (previous) Object.assign(previous, artifact);
  else chat.artifacts.push(artifact);
  chat.activeArtifactId = id;
  chat.updatedAt = now;
  chat.localTurn!.wroteProject = true;
}

type ReadProject = ReturnType<typeof projectStorage>;
type Dispatch = (args: Data, revisions?: Record<string, string>) => Promise<McpToolCallResponse>;

function deny(): never {
  throw new CloudError('PROJECT_GRANT_REQUIRED', 'Attach a writable project to this conversation first.', { status: 403 });
}

export function createLocalProjects(
  db: Database, record: (turn: ProjectTurn, project: SavedProject) => Promise<void>, storage?: ReadProject, sandbox?: LocalSandbox,
) {
  const projects = createPgChatProjectStores(db);
  const linked = async (turn: ProjectTurn) => (await projects.forOwner(turn).list(turn.chatId)).filter(p => p.access === 'rw');

  // Only the gateway's verified create result can add and mount another project mid-turn.
  function withMount<T>(turn: ProjectTurn, call: T) {
    if (!turn.turnId.startsWith(LOCAL_TURN_PREFIX)) return call;
    return { ...call, async mountCreatedProject(_owner: unknown, _claims: unknown, project: SandboxProject) {
      if (project.access !== 'rw' || !project.shelfProjectId || !isMountableProjectId(project.projectId)) return deny();
      return (sandbox ?? sandboxUnavailable()).mount(turn, project);
    } };
  }

  async function prepare(auth: AuthContext, chat: SuperAgentChat, table: ReturnType<typeof projects.forOwner>) {
    if (!storage) return [];
    const records = await table.list(chat.id);
    const bound = records.filter(p => p.access === 'rw').map(({ studio, projectId }) => ({ studio, projectId }));
    const attachments = chat.messages.at(-1)?.attachments ?? [];
    const targets = [
      ...attachments.map(a => ({ kind: a.kind, id: a.id })),
      ...chat.artifacts.filter(a => a.id === chat.activeArtifactId).map(a => ({ kind: a.kind, id: a.projectId })),
    ];
    for (const { kind, id } of targets) {
      const studio = AGENT_PROJECT_STUDIOS.find(s => s + '-project' === kind);
      if (!studio || !id || bound.some(p => p.studio === studio && p.projectId === id)) continue;
      if (records.some(p => p.studio === studio && p.projectId === id)) deny();
      bound.push({ studio, projectId: id });
    }
    const saved: SavedProject[] = [];
    for (const { studio, projectId } of bound) {
      const p = await storage.get(auth, studio, projectId);
      const existing = records.find(r => r.studio === studio && r.projectId === projectId);
      if (existing?.shelfProjectId && existing.shelfProjectId !== p.shelfProjectId) deny();
      if (studio !== 'motion' && (!p.shelfProjectId || !isMountableProjectId(projectId))) deny();
      const binding = await table.add(chat.id, { studio, projectId, shelfProjectId: p.shelfProjectId, access: 'rw' });
      if (binding.access !== 'rw' || binding.shelfProjectId !== p.shelfProjectId) deny();
      saved.push(p);
    }
    return saved;
  }

  async function deliver(auth: AuthContext, chat: SuperAgentChat, revisions: Record<string, string>) {
    if (!storage) return;
    const turn = { workspaceId: auth.workspaceId, userId: auth.userId, chatId: chat.id, turnId: chat.localTurn!.turnId };
    for (const { studio, projectId, shelfProjectId } of await linked(turn)) {
      if (studio === 'motion' || !shelfProjectId || !Object.hasOwn(revisions, shelfProjectId)) continue;
      const p = await storage.get(auth, studio, projectId);
      if (p.shelfProjectId !== shelfProjectId || p.revision !== revisions[shelfProjectId]) {
        throw new CloudError('VERSION_CONFLICT', 'The project changed before delivery.', { status: 409 });
      }
      const saved = await storage.deliver(auth, p, { chatId: turn.chatId, turnId: turn.turnId });
      if (saved.revision !== p.revision) throw new CloudError('VERSION_CONFLICT', 'Project revision changed.', { status: 409 });
      presentLocalProject(chat, saved);
    }
  }

  async function call(auth: AuthContext, name: string, args: Data, dispatch: Dispatch, id: string): Promise<McpToolCallResponse> {
    const { workspaceId, userId, pilotTurn } = auth;
    if (!pilotTurn || !hasScope(auth, 'projects:read') || !hasScope(auth, 'projects:write')
      || !hasMinRole(auth, 'editor') || !isWorkspaceWritable(auth)) deny();
    const turn = { workspaceId, userId, chatId: pilotTurn.chatId, turnId: pilotTurn.turnId };
    const chat = (await createPgConversationStores(db).forOwner(turn).chats.read(turn.chatId))?.chat as SuperAgentChat | undefined;
    if (chat?.localTurn?.turnId !== turn.turnId || chat.localTurn.status !== 'running') deny();
    const media = externalMediaTools.find(t => t.name === name);
    if (!name.startsWith('opendesign_') && !media) {
      const { input, projectIds } = scopedSandboxArgs(name, args, await linked(turn));
      let outcome = 'failed';
      try {
        const response = await (sandbox ?? sandboxUnavailable()).call(turn, id, name, input);
        if (!response.isError) outcome = response.structuredContent?.status === 'running' ? 'running' : 'completed';
        return response;
      } finally {
        console.info('[local-agent] sandbox tool', { turnId: turn.turnId, engine: chat.localTurn.engine, name, projectIds, outcome });
      }
    }
    if (media?.actions.includes('generate') && args.action === 'generate' && chat.localTurn.paidGenerationPolicy !== 'auto') {
      throw new CloudError('FORBIDDEN', 'Paid generation is unavailable in this turn.', { status: 403 });
    }
    if (media || ['opendesign_catalog', 'opendesign_asset_read'].includes(name)) {
      if (args.projectId || args.sessionId) deny();
      return dispatch(args);
    }
    const { action } = args;
    const create = name === 'opendesign_project_write' && action === 'create';
    const asset = name === 'opendesign_asset_write';
    const nested = args.params as Data | undefined;
    const projectId = args.projectId ?? (asset ? nested?.projectId : undefined);
    const bound = await linked(turn);
    const target = bound.find(p => p.projectId === projectId && (asset || p.studio === args.studio));
    const studio = args.studio ?? target?.studio;
    if (name === 'opendesign_project_read' && action === 'list') {
      const data = { projects: bound.filter(p => p.studio === studio).map(({ projectId, access }) => ({ projectId, access })) };
      return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
    }
    if (args.sessionId || args.gameId || nested?.sessionId || nested?.gameId || nested?.projectId && nested.projectId !== projectId
      || (name === 'opendesign_project_write' && !['create', 'duplicate', 'update_meta', 'set_status'].includes(String(action)))) deny();
    if (create && projectId !== undefined) deny();
    if (!create && !target && !(projectId === undefined && (asset || name === 'opendesign_present'
      && (typeof args.assetId === 'string' || args.target === 'workspace_surface')))) deny();
    if ((studio === 'game' || studio === 'design') && !sandbox) return sandboxUnavailable();
    if (target && storage) {
      const current = await storage.get(auth, target.studio, target.projectId);
      if (target.shelfProjectId && target.shelfProjectId !== current.shelfProjectId) deny();
    }
    const revisions = target?.shelfProjectId && !(studio === 'design' && name === 'opendesign_project_read') ? await (sandbox ?? sandboxUnavailable()).commit(turn) : undefined;
    const response = await dispatch(args, revisions);
    const data = response.structuredContent;
    if (!response.isError && data && typeof data.projectId === 'string' && (create || action === 'duplicate'
      || name === 'opendesign_file_write' || name === 'opendesign_present') && storage
      && (studio === 'motion' || studio === 'game' || studio === 'design')) {
      const saved = await storage.get(auth, studio, data.projectId);
      if (studio === 'motion' && typeof data.previewUrl === 'string') saved.previewUrl = data.previewUrl;
      await record(turn, saved);
    }
    return response;
  }
  return { call, withMount, prepare, deliver, sandbox };
}
