/**
 * Re-exports the canonical Workflow Apps contracts from `packages/workflow-apps-contracts`
 * alongside the legacy `/motion-api/apps` path helpers used by `opengame-api` during the
 * standalone cutover window.
 */
export * from '../packages/workflow-apps-contracts/src/index.ts';

const WORKFLOW_APPS_API_SEGMENTS = ['motion-api', 'apps'] as const;
const WORKFLOW_ASSETS_API_SEGMENTS = ['motion-api', 'assets'] as const;

export function workflowAppsApiPath(suffix = ''): string {
  const root = `/${WORKFLOW_APPS_API_SEGMENTS.join('/')}`;
  if (!suffix) return root;
  return `${root}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}

export function workflowAssetContentPath(assetId: string, versionId: string, download = false): string {
  const base = `/${WORKFLOW_ASSETS_API_SEGMENTS.join('/')}/${encodeURIComponent(assetId)}/versions/${encodeURIComponent(versionId)}/file`;
  return download ? `${base}?download=1` : base;
}
