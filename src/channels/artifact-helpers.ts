import { LEGACY_API_PREFIX } from '../../shared/api-paths.ts';
import type { ChannelArtifactSummary, OutboundLinkItem } from './types.ts';

const INTERNAL_WORKSPACE_FILE_CONTENT_RE = /\/(?:motion-api|cloud-api|api)\/super-agent\/file-content(?:[?#]|$)/i;
const CLOUD_ASSETS_FILE_PATH_RE = /^\/cloud-api\/assets\/([a-zA-Z0-9_-]+)\/versions\/([a-zA-Z0-9_-]+)\/(?:file|media)$/i;
const IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|webp|gif|bmp|tiff?|heic)(?:[?#]|$)/i;

export function absoluteUrl(
  raw: string | undefined,
  publicOrigin: string,
  previewOrigin?: string,
): string | undefined {
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[/\\]{2}/.test(raw)) return undefined;
  const base = raw.startsWith('/design-preview/') || raw.startsWith('/share/')
    ? (previewOrigin || publicOrigin)
    : publicOrigin;
  try {
    return new URL(raw, base).toString();
  } catch {
    // fail-open: invalid relative URL degrades to undefined
    return undefined;
  }
}

export function isInternalWorkspaceFileContentUrl(url: string | undefined): boolean {
  return Boolean(url && INTERNAL_WORKSPACE_FILE_CONTENT_RE.test(url));
}

export function canonicalizeLibraryAssetUrl(
  rawUrl: string | undefined,
  publicOrigin: string,
): string | undefined {
  if (!rawUrl) return undefined;
  let expectedOrigin: string | null = null;
  try {
    expectedOrigin = new URL(publicOrigin).origin;
  } catch {
    expectedOrigin = null;
  }
  const isRelative = /^\/(?![/\\])/.test(rawUrl);
  const baseOrigin = expectedOrigin ?? 'http://localhost';
  try {
    const parsed = new URL(rawUrl, baseOrigin);
    if (isRelative) {
      if (parsed.origin !== baseOrigin) return rawUrl;
    } else if (!expectedOrigin || parsed.origin !== expectedOrigin) {
      return rawUrl;
    }
    const match = CLOUD_ASSETS_FILE_PATH_RE.exec(parsed.pathname);
    if (!match) return rawUrl;
    const nextPath = `${LEGACY_API_PREFIX}/assets/${match[1]}/versions/${match[2]}/file`;
    return isRelative
      ? `${nextPath}${parsed.search}${parsed.hash}`
      : `${parsed.origin}${nextPath}${parsed.search}${parsed.hash}`;
  } catch {
    // fail-open: preserve unparseable URL candidates for downstream validation
    return rawUrl;
  }
}

export function isImageFileArtifact(artifact: ChannelArtifactSummary): boolean {
  if (/^image\/(?!svg\+xml)/i.test(artifact.mimeType ?? '')) return true;
  for (const candidate of [artifact.filePath, artifact.downloadUrl, artifact.previewUrl, artifact.url]) {
    if (candidate && IMAGE_EXTENSION_RE.test(candidate)) return true;
  }
  return false;
}

export function disambiguateRepeatedLinkLabels(links: readonly OutboundLinkItem[]): OutboundLinkItem[] {
  const totals = new Map<string, number>();
  for (const link of links) {
    totals.set(link.label, (totals.get(link.label) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return links.map((link) => {
    const total = totals.get(link.label) ?? 0;
    if (total <= 1) return link;
    const next = (seen.get(link.label) ?? 0) + 1;
    seen.set(link.label, next);
    return { ...link, label: `${link.label} ${next}` };
  });
}

export function collapseSupersededMotionExports<T extends { kind: string; projectId?: string }>(
  artifacts: readonly T[],
): T[] {
  const latestExportIndexByProject = new Map<string, number>();
  for (let i = 0; i < artifacts.length; i += 1) {
    const art = artifacts[i];
    if (art?.kind === 'motion-export' && art.projectId) {
      latestExportIndexByProject.set(art.projectId, i);
    }
  }
  if (latestExportIndexByProject.size === 0) return [...artifacts];
  return artifacts.filter((art, idx) => (
    art.kind !== 'motion-export'
    || !art.projectId
    || latestExportIndexByProject.get(art.projectId) === idx
  ));
}
