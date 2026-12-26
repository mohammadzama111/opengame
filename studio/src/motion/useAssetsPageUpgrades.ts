import { useCallback, useMemo } from 'react';
import { assetMediaUrl, type AssetVersion, type LibraryAsset } from '../../../shared/asset-library';
import type { DesignProject } from '../../../shared/design-project';
import { rankSearchResults } from '../../../shared/fuzzy-search';
import { designClient } from '../design/designClient';
import type { Translate } from '../i18n/I18n';
import { publicUrl } from '../utils/publicBase';
import type { AssetKind } from './AssetBrowser';
import type { AssetDraft } from './AssetComposer';
import type { AssetQuickStudioAction } from './AssetDetailWorkspace';
import type { AssetToolbarTabCounts } from './AssetGalleryToolbar';
import { mediaEditorDestination, type StudioDestination } from './studioDestinations';
import type { StudioProjectSelection } from './StudioProjectsSection';
import type { GameCard } from '../../../shared/game-contract';
import type { TvProjectCard } from './tv/TvAssetsSection';
import { motionApi, type SavedProject } from './useWorkspace';

type RefreshableProjects<T> = {
  projects: T[];
  refresh: () => void;
};

type RefreshableNullableProjects<T> = {
  projects: T[] | null;
  refresh: () => void;
};

export function useTrashedProjectBatchActions({
  trashedDesignProjects,
  trashedMotionProjects,
  myDesignProjects,
  myMotionProjects,
}: {
  trashedDesignProjects: RefreshableProjects<DesignProject>;
  trashedMotionProjects: RefreshableProjects<SavedProject>;
  myDesignProjects: RefreshableNullableProjects<DesignProject>;
  myMotionProjects: RefreshableNullableProjects<SavedProject>;
}) {
  const restoreTrashedProjectByKind = useCallback(async (projectKind: 'design' | 'motion', projectId: string) => {
    if (projectKind === 'design') {
      await designClient.restoreProject(projectId);
    } else {
      await motionApi(`/projects/${encodeURIComponent(projectId)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    }
  }, []);

  const deleteTrashedProjectByKind = useCallback(async (projectKind: 'design' | 'motion', projectId: string) => {
    if (projectKind === 'design') {
      await designClient.deleteProject(projectId);
    } else {
      await motionApi(`/projects/${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
      });
    }
  }, []);

  const refreshAfterTrashProjectMutation = useCallback((kinds: ReadonlySet<'design' | 'motion'>) => {
    if (kinds.has('design')) {
      trashedDesignProjects.refresh();
      myDesignProjects.refresh();
    }
    if (kinds.has('motion')) {
      trashedMotionProjects.refresh();
      myMotionProjects.refresh();
    }
  }, [myDesignProjects, myMotionProjects, trashedDesignProjects, trashedMotionProjects]);

  const restoreAllTrashedProjects = useCallback(async () => {
    let restored = 0;
    let failed = 0;
    for (const project of trashedDesignProjects.projects) {
      try {
        await designClient.restoreProject(project.id);
        restored++;
      } catch {
        failed++;
      }
    }
    for (const project of trashedMotionProjects.projects) {
      try {
        await motionApi(`/projects/${encodeURIComponent(project.id)}/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        restored++;
      } catch {
        failed++;
      }
    }
    if (trashedDesignProjects.projects.length > 0) {
      trashedDesignProjects.refresh();
      myDesignProjects.refresh();
    }
    if (trashedMotionProjects.projects.length > 0) {
      trashedMotionProjects.refresh();
      myMotionProjects.refresh();
    }
    return { restored, failed };
  }, [myDesignProjects, myMotionProjects, trashedDesignProjects, trashedMotionProjects]);

  const emptyTrashedProjects = useCallback(async () => {
    let deleted = 0;
    let failed = 0;
    for (const project of trashedDesignProjects.projects) {
      try {
        await designClient.deleteProject(project.id);
        deleted++;
      } catch {
        failed++;
      }
    }
    for (const project of trashedMotionProjects.projects) {
      try {
        await motionApi(`/projects/${encodeURIComponent(project.id)}`, {
          method: 'DELETE',
        });
        deleted++;
      } catch {
        failed++;
      }
    }
    if (trashedDesignProjects.projects.length > 0) trashedDesignProjects.refresh();
    if (trashedMotionProjects.projects.length > 0) trashedMotionProjects.refresh();
    return { deleted, failed };
  }, [trashedDesignProjects, trashedMotionProjects]);

  return {
    restoreTrashedProjectByKind,
    deleteTrashedProjectByKind,
    refreshAfterTrashProjectMutation,
    restoreAllTrashedProjects,
    emptyTrashedProjects,
  };
}

export function useAssetsLibrarySummary({
  studio,
  kind,
  studioProjectView,
  showAllProjectsShelf,
  workspaceReadOnly,
  isTeamWorkspace,
  query,
  source,
  browserTotal,
  visibleAssets,
  designProjects,
  motionProjects,
  games,
  tvProjects,
  trashedDesignProjects,
  trashedMotionProjects,
  gameStudioEnabled,
  opentvCloudEnabled,
  gameRowColumns,
}: {
  studio: boolean;
  kind: AssetKind;
  studioProjectView: string | null;
  showAllProjectsShelf: boolean;
  workspaceReadOnly: boolean;
  isTeamWorkspace: boolean;
  query: string;
  source: string;
  browserTotal: number | null;
  visibleAssets: LibraryAsset[];
  designProjects: DesignProject[] | null;
  motionProjects: SavedProject[] | null;
  games: GameCard[] | null;
  tvProjects: TvProjectCard[] | null;
  trashedDesignProjects: DesignProject[];
  trashedMotionProjects: SavedProject[];
  gameStudioEnabled: boolean;
  opentvCloudEnabled: boolean;
  gameRowColumns: number;
}) {
  const trashedProjectCount = trashedDesignProjects.length + trashedMotionProjects.length;

  const toGameSearchable = (g: GameCard) => ({
    id: g.id,
    title: g.title,
    description: g.description,
    tags: [g.genre, ...(g.style ? [g.style] : []), ...(g.setting ? [g.setting] : [])],
    aliases: [
      g.title,
      ...Object.values(g.i18n ?? {}).flatMap(loc => [loc?.title ?? '', loc?.description ?? '']),
    ],
  });

  const hasMatchingProjectsInAll = useMemo(() => {
    const trimmed = query.trim();
    if (!showAllProjectsShelf || !trimmed) return false;
    if (rankSearchResults(designProjects ?? [], trimmed, p => ({ id: p.id, title: p.title, subtitle: p.scenario ?? 'design', tags: [p.scenario ?? 'design'] })).length > 0) return true;
    if (rankSearchResults(motionProjects ?? [], trimmed, p => ({ id: p.id, title: p.title, subtitle: 'Motion' })).length > 0) return true;
    if (gameStudioEnabled && rankSearchResults(games ?? [], trimmed, toGameSearchable).length > 0) return true;
    if (opentvCloudEnabled && rankSearchResults(tvProjects ?? [], trimmed, p => ({ id: p.id, title: p.title, subtitle: p.kind ?? 'tv', tags: [p.kind ?? 'tv'] })).length > 0) return true;
    return false;
  }, [showAllProjectsShelf, query, designProjects, motionProjects, gameStudioEnabled, games, opentvCloudEnabled, tvProjects]);

  const tabCounts = useMemo<AssetToolbarTabCounts>(() => {
    const counts: AssetToolbarTabCounts = {};
    if (designProjects) counts.design = designProjects.length;
    if (motionProjects) counts.motion = motionProjects.length;
    if (gameStudioEnabled && games) counts.games = games.length;
    if (opentvCloudEnabled && tvProjects) counts.tv = tvProjects.length;
    if (!studioProjectView && browserTotal !== null && !query && source === 'all') {
      if (kind === 'trash') {
        counts.trash = browserTotal + trashedProjectCount;
      } else if (kind === 'all') {
        counts.all = browserTotal
          + (counts.design ?? 0)
          + (counts.motion ?? 0)
          + (counts.games ?? 0)
          + (counts.tv ?? 0);
      } else {
        counts[kind] = browserTotal;
      }
    }
    return counts;
  }, [
    designProjects,
    motionProjects,
    gameStudioEnabled,
    games,
    opentvCloudEnabled,
    tvProjects,
    studioProjectView,
    browserTotal,
    query,
    source,
    kind,
    trashedProjectCount,
  ]);

  const visibleBulkIds = useMemo(() => {
    const ids: string[] = [];
    if (!studio && kind === 'trash' && !workspaceReadOnly) {
      for (const project of trashedDesignProjects) ids.push(`trash-design:${project.id}`);
      for (const project of trashedMotionProjects) ids.push(`trash-motion:${project.id}`);
    } else if (showAllProjectsShelf && !workspaceReadOnly) {
      const canManage = (isOwner?: boolean) => (isTeamWorkspace ? isOwner !== false : true);
      const q = query.trim();
      const designBase = designProjects ?? [];
      const designShelf = (q
        ? rankSearchResults(designBase, q, p => ({ id: p.id, title: p.title, tags: [p.scenario ?? 'design'] })).map(r => r.item)
        : [...designBase].sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))
      ).slice(0, 5);
      for (const project of designShelf) {
        if (canManage(project.isOwner)) ids.push(`design:${project.id}`);
      }
      const motionBase = motionProjects ?? [];
      const motionShelf = (q
        ? rankSearchResults(motionBase, q, p => ({ id: p.id, title: p.title, subtitle: 'Motion' })).map(r => r.item)
        : [...motionBase].sort((a, b) => (b.openedAt ?? b.createdAt ?? 0) - (a.openedAt ?? a.createdAt ?? 0))
      ).slice(0, 5);
      for (const project of motionShelf) {
        if (canManage(project.isOwner)) ids.push(`motion:${project.id}`);
      }
      if (gameStudioEnabled) {
        const gameBase = games ?? [];
        const gameShelf = (q
          ? rankSearchResults(gameBase, q, toGameSearchable).map(r => r.item)
          : gameBase
        ).slice(0, gameRowColumns);
        for (const game of gameShelf) {
          if (canManage(game.isOwner)) ids.push(`game:${game.id}`);
        }
      }
      if (opentvCloudEnabled) {
        const tvBase = tvProjects ?? [];
        const tvShelf = (q
          ? rankSearchResults(tvBase, q, p => ({ id: p.id, title: p.title, tags: [p.kind ?? 'tv'] })).map(r => r.item)
          : [...tvBase].sort((a, b) => Date.parse(b.updatedAt ?? b.createdAt ?? '') - Date.parse(a.updatedAt ?? a.createdAt ?? ''))
        ).slice(0, 5);
        for (const project of tvShelf) {
          if (canManage(project.isOwner)) ids.push(`tv:${project.id}`);
        }
      }
    }
    for (const asset of visibleAssets) ids.push(asset.id);
    return ids;
  }, [
    studio,
    kind,
    trashedDesignProjects,
    trashedMotionProjects,
    showAllProjectsShelf,
    workspaceReadOnly,
    isTeamWorkspace,
    query,
    designProjects,
    motionProjects,
    gameStudioEnabled,
    gameRowColumns,
    games,
    opentvCloudEnabled,
    tvProjects,
    visibleAssets,
  ]);

  return { trashedProjectCount, hasMatchingProjectsInAll, tabCounts, visibleBulkIds };
}

export function useProjectShelfSelections(
  active: boolean,
  selectedIdSet: ReadonlySet<string>,
  toggleId: (id: string) => void,
) {
  return useMemo(() => {
    const makeSelection = (prefix: string): StudioProjectSelection => ({
      active,
      isSelected: (id: string) => selectedIdSet.has(`${prefix}:${id}`),
      onToggle: (id: string) => toggleId(`${prefix}:${id}`),
    });
    return {
      trashedDesign: makeSelection('trash-design'),
      trashedMotion: makeSelection('trash-motion'),
      design: makeSelection('design'),
      motion: makeSelection('motion'),
      game: makeSelection('game'),
      tv: makeSelection('tv'),
    };
  }, [active, selectedIdSet, toggleId]);
}

export function useAssetDetailQuickActions({
  selected,
  version,
  onOpenStudio,
  validateLibraryReference,
  reportUseAsReference,
  onToastInfo,
  onError,
  t,
}: {
  selected?: LibraryAsset;
  version?: AssetVersion;
  onOpenStudio?: (destination: StudioDestination, initialDraft?: AssetDraft) => void;
  validateLibraryReference: (asset: LibraryAsset, versionId: string, strict?: boolean) => string | undefined;
  reportUseAsReference: () => void;
  onToastInfo: (message: string) => void;
  onError: (message: string) => void;
  t: Translate;
}) {
  const copySelectedUrl = useCallback(async () => {
    if (!selected || !version) return;
    const path = publicUrl(assetMediaUrl(selected.id, version.id));
    const absoluteUrl = typeof window !== 'undefined' ? new URL(path, window.location.origin).toString() : path;
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      onToastInfo(t('Link copied'));
    } catch {
      onError(t('Could not copy link'));
    }
  }, [onError, onToastInfo, selected, t, version]);

  const copySelectedImage = useCallback(async () => {
    if (!selected || !version || selected.modality !== 'image') return;
    const url = assetMediaUrl(selected.id, version.id);
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image write unsupported');
      }
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch image');
      const rawBlob = await res.blob();
      let pngBlob = rawBlob;
      if (rawBlob.type !== 'image/png') {
        const bitmap = await createImageBitmap(rawBlob);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        pngBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not encode PNG'))), 'image/png');
        });
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      onToastInfo(t('Image copied'));
    } catch {
      onError(t('Could not copy image to clipboard'));
    }
  }, [onError, onToastInfo, selected, t, version]);

  const handleQuickStudioAction = useCallback((sceneId: AssetQuickStudioAction) => {
    if (!selected || !version || selected.modality !== 'image' || !onOpenStudio) return;
    const invalidReason = validateLibraryReference(selected, version.id, true);
    if (invalidReason) { onError(invalidReason); return; }
    reportUseAsReference();
    onOpenStudio(mediaEditorDestination(sceneId), {
      modality: sceneId === 'image-to-video' ? 'video' : 'image',
      prompt: '',
      references: [{
        reference: {
          assetId: selected.id,
          versionId: version.id,
          ...(sceneId === 'image-to-video' ? { role: 'first_frame' as const } : {}),
        },
        name: selected.name,
      }],
    });
  }, [onError, onOpenStudio, reportUseAsReference, selected, validateLibraryReference, version]);

  return { copySelectedUrl, copySelectedImage, handleQuickStudioAction };
}
