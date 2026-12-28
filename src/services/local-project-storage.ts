import type { ShelfClient } from '../../gateway/cloud/shelf/client.ts';
import type { CloudDataOwner } from '../../shared/cloud-data-dir.ts';
import type { DesignProjectDetail } from '../../shared/design-project.ts';
import { CloudError } from '../contracts/errors.ts';
import { canReadGameDraft, type GameProjectReadPort } from './game-ports.ts';
import type { WorkspaceService } from './workspace-service.ts';
import type { AuthContext } from '../contracts/auth.ts';
import type { SavedProject } from './local-agent-projects.ts';

type Design = {
  recordAgentChange(id: string, origin: string, tracking: { chatId: string; turnId: string }): Promise<{ project: DesignProjectDetail }>;
  get(id: string): Promise<DesignProjectDetail>;
  shelfProject(id: string): Promise<string | undefined>;
};
export type ProjectPorts = {
  shelf?: Pick<ShelfClient, 'getRevision'> | null;
  games?: Pick<GameProjectReadPort, 'getProject'>;
  workspace: Pick<WorkspaceService, 'getProject'>;
  design: boolean;
  load(): Promise<{
    designProjectsFor?(owner: CloudDataOwner): Promise<unknown>;
    refreshGameDelivery(owner: CloudDataOwner, id: string): Promise<void>;
  }>;
};
const unavailable = (): never => { throw new CloudError('SERVICE_UNAVAILABLE', 'Project storage is unavailable.', { status: 503 }); };
export function projectStorage(ports: ProjectPorts) {
  const designs = async (owner: CloudDataOwner) => {
    if (!ports.design) return unavailable();
    const service = await (await ports.load()).designProjectsFor?.(owner);
    return service ? service as Design : unavailable();
  };
  const designInfo = async (service: Design, project: DesignProjectDetail): Promise<SavedProject> => {
    const { id: projectId, revision, title, entry, scenario, versionId } = project;
    const shelfProjectId = await service.shelfProject(projectId);
    if (!shelfProjectId || project.trashedAt) return unavailable();
    return { studio: 'design', projectId, revision, title, entry, scenario, versionId: versionId ?? undefined, shelfProjectId };
  };
  async function get(auth: AuthContext, studio: SavedProject['studio'], projectId: string): Promise<SavedProject> {
    if (studio === 'motion') {
      const p = await ports.workspace.getProject(auth, projectId, { allowTrashed: false });
      return { studio, projectId, title: p.title, revision: p.revision, versionId: p.currentVersionId ?? undefined, sessionId: p.sessionId };
    }
    if (studio === 'design') {
      const service = await designs(auth);
      return designInfo(service, await service.get(projectId));
    }
    const game = await ports.games?.getProject(auth, projectId);
    if (!game || game.id !== projectId || !game.shelfProjectId || !canReadGameDraft(auth, game, 'owner-only')) {
      throw new CloudError('PROJECT_NOT_FOUND', 'Owned game not found.');
    }
    const { revision } = await (ports.shelf ?? unavailable()).getRevision({ projectId: game.shelfProjectId });
    return { studio, projectId, revision, versionId: revision, title: game.title, shelfProjectId: game.shelfProjectId };
  }

  async function deliver(auth: AuthContext, p: SavedProject, tracking: { chatId: string; turnId: string }) {
    if (p.studio === 'design') {
      const service = await designs(auth);
      const { project } = await service.recordAgentChange(p.projectId, '', tracking);
      return designInfo(service, project);
    }
    if (p.studio === 'game') await (await ports.load()).refreshGameDelivery(auth, p.projectId);
    return p;
  }
  return { get, deliver };
}
