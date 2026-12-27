import {
  workflowAppsApiPath,
  type CloneVariantsInput,
  type CreateWorkflowAppBatchInput,
  type WorkflowAppBootstrapInfo,
  type WorkflowAppDefinition,
  type WorkflowAppQueueScope,
  type WorkflowAppRunRecord,
} from '../../../shared/workflow-apps';
import { studioApiFetch } from '../utils/studioApiFetch';

export interface WorkflowAppSessionOwner {
  readonly userId: string;
  readonly workspaceId: string;
}

interface WorkflowAppSessionConflictCurrent {
  readonly user?: string;
  readonly workspace?: string;
  readonly label?: string;
}

class WorkflowAppHttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly current?: WorkflowAppSessionConflictCurrent;

  constructor(message: string, status: number, code?: string, current?: WorkflowAppSessionConflictCurrent) {
    super(message);
    this.name = 'WorkflowAppHttpError';
    this.status = status;
    this.code = code;
    this.current = current;
  }
}

export function isWorkflowAppAuthError(error: unknown): boolean {
  return error instanceof WorkflowAppHttpError && (error.status === 401 || error.code === 'UNAUTHORIZED');
}

export function getWorkflowAppSessionMismatch(
  error: unknown,
): { readonly kind: 'account' | 'workspace'; readonly label?: string } | null {
  if (!(error instanceof WorkflowAppHttpError) || error.status !== 409) return null;
  const label = typeof error.current?.label === 'string' && error.current.label.trim()
    ? error.current.label.trim()
    : undefined;
  if (error.code === 'DRAFT_OWNER_MISMATCH') return { kind: 'account', label };
  if (error.code === 'DRAFT_WORKSPACE_MISMATCH') return { kind: 'workspace', label };
  return null;
}

function sessionOwnerHeaders(owner?: WorkflowAppSessionOwner): Record<string, string> {
  if (!owner?.userId || !owner?.workspaceId) return {};
  return {
    'x-studio-draft-state': 'owned',
    'x-studio-draft-user-id': owner.userId,
    'x-studio-draft-workspace-id': owner.workspaceId,
  };
}

async function requestJson<T>(suffix = '', init: RequestInit = {}): Promise<T> {
  const response = await studioApiFetch(workflowAppsApiPath(suffix), {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    let current: WorkflowAppSessionConflictCurrent | undefined;
    try {
      const payload = (await response.json()) as {
        code?: string;
        error?: string;
        message?: string;
        current?: WorkflowAppSessionConflictCurrent;
      };
      if (typeof payload.code === 'string' && payload.code) code = payload.code;
      if (typeof payload.error === 'string' && payload.error) message = payload.error;
      else if (typeof payload.message === 'string' && payload.message) message = payload.message;
      if (payload.current && typeof payload.current === 'object') current = payload.current;
    } catch {
      // fail-open: fall back to HTTP status when error payload is non-JSON.
    }
    throw new WorkflowAppHttpError(message, response.status, code, current);
  }
  return (await response.json()) as T;
}

export async function listWorkflowApps(): Promise<WorkflowAppDefinition[]> {
  const data = await requestJson<{ apps?: WorkflowAppDefinition[] }>('');
  return Array.isArray(data.apps) ? data.apps : [];
}

export async function getWorkflowAppBootstrap(slug: string): Promise<WorkflowAppBootstrapInfo> {
  const data = await requestJson<{ bootstrap: WorkflowAppBootstrapInfo }>(
    `/${encodeURIComponent(slug)}/bootstrap`,
  );
  return data.bootstrap;
}

export async function listWorkflowAppRuns(
  slug: string,
  options: { limit?: number; scope?: WorkflowAppQueueScope } = {},
): Promise<WorkflowAppRunRecord[]> {
  const limit = options.limit ?? 50;
  const scope = options.scope ?? 'team';
  const data = await requestJson<{ runs?: WorkflowAppRunRecord[] }>(
    `/${encodeURIComponent(slug)}/runs?limit=${encodeURIComponent(String(limit))}&scope=${encodeURIComponent(scope)}`,
  );
  return Array.isArray(data.runs) ? data.runs : [];
}

export async function submitWorkflowAppBatch(
  slug: string,
  input: CreateWorkflowAppBatchInput,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<{ batchId: string; runs: WorkflowAppRunRecord[] }> {
  return requestJson<{ batchId: string; runs: WorkflowAppRunRecord[] }>(`/${encodeURIComponent(slug)}/runs`, {
    method: 'POST',
    headers: sessionOwnerHeaders(sessionOwner),
    body: JSON.stringify(input),
  });
}

export async function confirmWorkflowAppRun(
  slug: string,
  runId: string,
  feedback?: string,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<WorkflowAppRunRecord> {
  const data = await requestJson<{ run: WorkflowAppRunRecord }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/confirm`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify(feedback?.trim() ? { feedback: feedback.trim() } : {}),
    },
  );
  return data.run;
}

export async function approveWorkflowAppRunsBatch(
  slug: string,
  runIds?: readonly string[],
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<{ approvedCount: number; runs: WorkflowAppRunRecord[] }> {
  return requestJson<{ approvedCount: number; runs: WorkflowAppRunRecord[] }>(
    `/${encodeURIComponent(slug)}/runs/approve-batch`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify(runIds && runIds.length > 0 ? { runIds } : {}),
    },
  );
}

export async function rerollWorkflowAppCast(
  slug: string,
  runId: string,
  adjustPrompt?: string,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<WorkflowAppRunRecord> {
  const data = await requestJson<{ run: WorkflowAppRunRecord }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/reroll-cast`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify(adjustPrompt?.trim() ? { adjustPrompt: adjustPrompt.trim() } : {}),
    },
  );
  return data.run;
}

export async function rerollWorkflowAppShot(
  slug: string,
  runId: string,
  shotIndex: number,
  options?:
    | string
    | {
        readonly adjustPrompt?: string;
        readonly videoModel?: string;
        readonly retryAllFailed?: boolean;
      },
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<WorkflowAppRunRecord> {
  const payload: Record<string, unknown> = {};
  if (typeof options === 'string') {
    if (options.trim()) payload.adjustPrompt = options.trim();
  } else if (options) {
    if (options.adjustPrompt?.trim()) payload.adjustPrompt = options.adjustPrompt.trim();
    if (options.videoModel?.trim()) payload.videoModel = options.videoModel.trim();
    if (options.retryAllFailed) payload.retryAllFailed = true;
  }
  const data = await requestJson<{ run: WorkflowAppRunRecord }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/shots/${encodeURIComponent(String(shotIndex))}/reroll`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify(payload),
    },
  );
  return data.run;
}

export async function retryWorkflowAppStitch(
  slug: string,
  runId: string,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<WorkflowAppRunRecord> {
  const data = await requestJson<{ run: WorkflowAppRunRecord }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/retry-stitch`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify({}),
    },
  );
  return data.run;
}

export async function cloneWorkflowAppVariants(
  slug: string,
  runId: string,
  input: CloneVariantsInput,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<{ batchId: string; runs: WorkflowAppRunRecord[] }> {
  return requestJson<{ batchId: string; runs: WorkflowAppRunRecord[] }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/clone-variants`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify(input),
    },
  );
}

export async function cancelWorkflowAppRun(
  slug: string,
  runId: string,
  sessionOwner?: WorkflowAppSessionOwner,
): Promise<WorkflowAppRunRecord> {
  const data = await requestJson<{ run: WorkflowAppRunRecord }>(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/cancel`,
    {
      method: 'POST',
      headers: sessionOwnerHeaders(sessionOwner),
      body: JSON.stringify({}),
    },
  );
  return data.run;
}

export function workflowArtifactDownloadUrl(slug: string, runId: string, slot: string, download = false): string {
  const base = workflowAppsApiPath(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(slot)}`,
  );
  return download ? `${base}?download=1` : base;
}

export function workflowExportZipUrl(slug: string, runId: string, include: readonly string[]): string {
  const base = workflowAppsApiPath(
    `/${encodeURIComponent(slug)}/runs/${encodeURIComponent(runId)}/export.zip`,
  );
  if (include.length === 0) return base;
  return `${base}?include=${encodeURIComponent(include.join(','))}`;
}

export { parseScriptFileLocally } from '../../../packages/workflow-apps-contracts/src/script-parser';
