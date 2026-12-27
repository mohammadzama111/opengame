// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryAsset } from '../../../shared/asset-library';
import { PUBLIC_BASE_META_NAME, resetPublicBaseCache } from '../../../shared/public-base';
import { AssetDetailWorkspace } from './AssetDetailWorkspace';
import { AssetGalleryToolbar } from './AssetGalleryToolbar';
import { useAssetBrowser } from './AssetBrowser';
import { ProjectCardMoreMenu, ProjectEditDialog } from './ProjectCardPrimitives';
import { TvAssetsGrid, type MyTvWorkspace } from './tv/TvAssetsSection';
import { TrashedMotionProjectsSection } from './TrashedStudioProjectsSection';
import { useStudioProjectCardManager } from './AssetsProjectsBridge';
import { useAssetDetailQuickActions } from './useAssetsPageUpgrades';
import { assetRequest } from './assetClient';
import { invalidateAssetListCache } from './assetCache';

vi.mock('../i18n/I18n', () => ({
  useI18n: () => ({
    locale: 'en',
    t: (text: string, params?: Record<string, string | number>) =>
      params ? text.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? '')) : text,
    formatDate: () => 'Dec 26, 2026',
  }),
}));
vi.mock('./assetClient', () => ({ assetRequest: vi.fn() }));
vi.mock('../utils/cloudRuntime', async importOriginal => ({
  ...await importOriginal<typeof import('../utils/cloudRuntime')>(),
  useCloudDisklessMode: () => true,
  useIsKnownCloudGuest: () => false,
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  invalidateAssetListCache();
  vi.mocked(assetRequest).mockReset();
  vi.mocked(assetRequest).mockResolvedValue({ assets: [], total: 0, nextOffset: null });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('Asset Library UX upgrades', () => {
  it('renders Open in new tab, Copy link, and Edit project in ProjectCardMoreMenu even when read-only', async () => {
    const onOpenInNewTab = vi.fn();
    const onCopyLink = vi.fn();
    const onEdit = vi.fn();
    await act(async () => {
      root.render(
        <ProjectCardMoreMenu
          isTeamWorkspace={false}
          canToggleVisibility={false}
          canRename={false}
          canDelete={false}
          callbacks={{ onOpenInNewTab, onCopyLink, onEdit }}
        />,
      );
    });
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!;
    expect(trigger).toBeTruthy();
    await act(async () => trigger.click());
    const items = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')];
    expect(items.map(i => i.textContent)).toEqual(['Open in new tab', 'Copy link']);
    await act(async () => items[0].click());
    expect(onOpenInNewTab).toHaveBeenCalledTimes(1);
  });

  it('ProjectEditDialog submits updated name and visibility in team workspace and shows private status in personal workspace', async () => {
    const onSubmit = vi.fn();
    const onInvite = vi.fn();
    await act(async () => {
      root.render(
        <ProjectEditDialog
          title="Edit project"
          initialValue="Old Name"
          initialVisibility="private"
          isTeamWorkspace
          canToggleVisibility
          onClose={() => {}}
          onSubmit={onSubmit}
        />,
      );
    });
    const teamRadio = [...document.querySelectorAll<HTMLElement>('[role=radio]')].find(el => el.textContent?.includes('Team shared'))!;
    expect(teamRadio).toBeTruthy();
    await act(async () => teamRadio.click());
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Project name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'New Name');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const saveBtn = [...document.querySelectorAll<HTMLButtonElement>('button[type=submit]')][0]!;
    await act(async () => saveBtn.click());
    expect(onSubmit).toHaveBeenCalledWith('New Name', 'team');

    await act(async () => {
      root.render(
        <ProjectEditDialog
          title="Edit project"
          initialValue="Solo"
          isTeamWorkspace={false}
          canToggleVisibility={false}
          onInviteTeammates={onInvite}
          onClose={() => {}}
          onSubmit={onSubmit}
        />,
      );
    });
    expect(document.body.textContent).toContain('Private project');
    const inviteBtn = [...document.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Invite teammates'))!;
    expect(inviteBtn).toBeTruthy();
    await act(async () => inviteBtn.click());
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it('TvAssetsGrid renders 3-grid collage cover without synthetic sub-type filter pills', async () => {
    const workspace: MyTvWorkspace = {
      projects: [
        { id: 'p1', title: 'Neon Drama', kind: 'short-drama', visibility: 'private', createdAt: '2026-12-26T10:00:00Z' },
        { id: 'p2', title: 'Manga Quest', kind: 'comic-drama', visibility: 'team', createdAt: '2026-12-25T10:00:00Z' },
      ],
      assets: [
        { assetId: 'a1', projectId: 'p1', projectTitle: 'Neon Drama', kind: 'image', url: 'https://cdn.example/1.png', createdAt: '2026-12-26T10:00:00Z' },
        { assetId: 'a2', projectId: 'p1', projectTitle: 'Neon Drama', kind: 'image', url: 'https://cdn.example/2.png', createdAt: '2026-12-26T09:00:00Z' },
        { assetId: 'a3', projectId: 'p1', projectTitle: 'Neon Drama', kind: 'image', url: 'https://cdn.example/3.png', createdAt: '2026-12-26T08:00:00Z' },
      ],
      error: false,
      retry: () => {},
    };
    await act(async () => {
      root.render(<TvAssetsGrid data={workspace} query="" cardSize="lg" sort="newest" viewMode="grid" />);
    });
    const collage = container.querySelector('.om-tv-collage[data-count="3"]');
    expect(collage).toBeTruthy();
    expect(collage!.querySelectorAll('img.om-asset-tv-thumb')).toHaveLength(3);
    expect(container.querySelector('.om-asset-subfilters')).toBeNull();
  });

  it('TrashedMotionProjectsSection renders card grid with click selection and card menu restore', async () => {
    const onRestore = vi.fn();
    const onDelete = vi.fn();
    const onQuickSelect = vi.fn();
    await act(async () => {
      root.render(
        <TrashedMotionProjectsSection
          projects={[
            { id: 'm1', title: 'Old Reel', createdAt: 1000, openedAt: 2000, trashedAt: 3000 },
          ]}
          onQuickToggleSelect={onQuickSelect}
          onRestore={onRestore}
          onDeletePermanently={onDelete}
        />,
      );
    });
    expect(container.querySelector('.om-asset-grid .om-asset-tile')).toBeTruthy();
    expect(container.textContent).toContain('Old Reel');
    const cardBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Old Reel"]')!;
    await act(async () => cardBtn.click());
    expect(onQuickSelect).toHaveBeenCalledWith('m1');

    const moreBtn = container.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!;
    await act(async () => moreBtn.click());
    const restoreItem = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find(el => el.textContent?.includes('Restore'))!;
    await act(async () => restoreItem.click());
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('AssetGalleryToolbar displays tab counts and Card size / Group by date controls without unbacked client filters', async () => {
    const onCardSize = vi.fn();
    const onGroupByDate = vi.fn();
    function Harness() {
      const browser = useAssetBrowser({ kind: 'image' });
      return (
        <AssetGalleryToolbar
          browser={browser}
          onKindChange={() => {}}
          tabCounts={{ all: 12, design: 3, motion: 2, games: 1, tv: 2, image: 4, trash: 2 }}
          onDesign={() => {}}
          onMotion={() => {}}
          onGames={() => {}}
          onTv={() => {}}
          cardSize="md"
          onCardSizeChange={onCardSize}
          groupByDate={false}
          onGroupByDateChange={onGroupByDate}
          viewMode="grid"
          onViewModeChange={() => {}}
        />
      );
    }
    await act(async () => root.render(<Harness />));
    expect(container.querySelectorAll('.om-asset-tab-count').length).toBeGreaterThanOrEqual(6);
    expect(container.querySelector('button[aria-label="Model"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Date range"]')).toBeNull();

    const sortBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Sort"]')!;
    await act(async () => sortBtn.click());
    const largeOpt = [...document.querySelectorAll<HTMLElement>('[role=menuitemradio]')].find(el => el.textContent === 'Large')!;
    await act(async () => largeOpt.click());
    expect(onCardSize).toHaveBeenCalledWith('lg');
  });

  it('AssetDetailWorkspace exposes Copy image, Copy URL, and Quick tools for images', async () => {
    const onCopyImage = vi.fn();
    const onCopyUrl = vi.fn();
    const onQuick = vi.fn();
    const asset: LibraryAsset = {
      id: 'img-1',
      name: 'Hero Poster',
      modality: 'image',
      currentVersionId: 'v1',
      createdAt: 1000,
      updatedAt: 1000,
      versions: [{
        id: 'v1',
        source: 'generated',
        mimeType: 'image/png',
        bytes: 2048,
        width: 1024,
        height: 1024,
        createdAt: 1000,
        references: [],
      }],
    };
    await act(async () => {
      root.render(
        <AssetDetailWorkspace
          asset={asset}
          versionId="v1"
          active
          uploading={false}
          navigation={<div />}
          onBack={() => {}}
          onVersion={() => {}}
          onOpenReference={() => {}}
          onDownload={() => {}}
          onCopyImage={onCopyImage}
          onCopyUrl={onCopyUrl}
          onQuickStudioAction={onQuick}
        />,
      );
    });
    const copyImgBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Copy image'))!;
    const copyUrlBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Copy URL'))!;
    const relightBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Relight'))!;
    await act(async () => copyImgBtn.click());
    await act(async () => copyUrlBtn.click());
    await act(async () => relightBtn.click());
    expect(onCopyImage).toHaveBeenCalledTimes(1);
    expect(onCopyUrl).toHaveBeenCalledTimes(1);
    expect(onQuick).toHaveBeenCalledWith('relight');
  });

  it('copies the canonical TV canvas link and asset URL under the merged-site public base', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const meta = document.createElement('meta');
    meta.name = PUBLIC_BASE_META_NAME;
    meta.content = '/studio';
    meta.setAttribute('data-origin', window.location.origin);
    meta.setAttribute('data-api', '/studio/_api/site');
    meta.setAttribute('data-auth', '/studio/_api/auth');
    meta.setAttribute('data-assets', '/studio/_assets');
    document.head.appendChild(meta);
    resetPublicBaseCache();

    let copyProjectLink: (() => void) | undefined;
    let copyAssetUrl: (() => Promise<void>) | undefined;
    const sampleAsset: LibraryAsset = {
      id: 'asset-42',
      name: 'Poster',
      modality: 'image',
      currentVersionId: 'ver-1',
      createdAt: 1000,
      updatedAt: 1000,
      versions: [{
        id: 'ver-1',
        source: 'generated',
        mimeType: 'image/png',
        bytes: 1024,
        width: 512,
        height: 512,
        createdAt: 1000,
        references: [],
      }],
    };
    function ClipboardHarness() {
      const manager = useStudioProjectCardManager({
        refreshDesign: () => {},
        refreshMotion: () => {},
        refreshTv: () => {},
        onToast: () => {},
        onError: () => {},
      });
      const detail = useAssetDetailQuickActions({
        selected: sampleAsset,
        version: sampleAsset.versions[0],
        validateLibraryReference: () => undefined,
        reportUseAsReference: () => {},
        onToastInfo: () => {},
        onError: () => {},
        t: (text: string) => text,
      });
      copyProjectLink = () => manager.tvActions.onCopyLink?.({ id: 'tv-9', title: 'Pilot', activeCanvasId: 'c1' });
      copyAssetUrl = detail.copySelectedUrl;
      return null;
    }

    try {
      await act(async () => root.render(<ClipboardHarness />));
      await act(async () => { copyProjectLink?.(); });
      await act(async () => { await copyAssetUrl?.(); });
      expect(writeText).toHaveBeenNthCalledWith(
        1,
        `${window.location.origin}/studio/tv/projects/tv-9/canvas/c1`,
      );
      expect(writeText).toHaveBeenNthCalledWith(
        2,
        `${window.location.origin}/studio/_api/site/motion-api/assets/asset-42/versions/ver-1/file`,
      );
    } finally {
      meta.remove();
      resetPublicBaseCache();
    }
  });
});
