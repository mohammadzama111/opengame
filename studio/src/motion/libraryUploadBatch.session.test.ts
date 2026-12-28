// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { apiUrl } from '../../../shared/api-paths';
import { MULTIPART_STORAGE_PREFIX, MULTIPART_THRESHOLD_BYTES, writeSavedMultipartSession } from '../hooks/cloudDirectUpload';
import { setCachedCloudDisklessMode } from '../utils/cloudRuntime';
import { studioApiFetch } from '../utils/studioApiFetch';
import { captureUploadOwner, uploadLibraryBatch } from './libraryUploadBatch';
import { installPrivateSession, readPrivateView } from './privateSession';
import { setPrivateSwrIdentity } from './swrCache';

it('does not mint a replacement ticket for an old file when its parts probe returns 404 after a switch', async () => {
  const parts = Promise.withResolvers<Response>();
  const tickets: string[] = [];
  let owner = 'a';
  const network = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/parts')) return parts.promise;
    if (path.endsWith('/tickets')) {
      tickets.push(JSON.parse(String(init?.body)).filename);
      return new Response(null, { status: 403 });
    }
    return Response.json({ authenticated: true, user: { id: owner }, activeWorkspaceId: 'one' },
      { headers: { 'X-Studio-Owner': owner } });
  });
  vi.stubGlobal('fetch', network);
  setCachedCloudDisklessMode(true);
  const dispose = installPrivateSession(account => {
    setPrivateSwrIdentity({ userId: account?.user?.id, workspaceId: 'one' });
  });
  try {
    await studioApiFetch(apiUrl('account/summary'));
    const file = new File([], 'private-a.mp4', { type: 'video/mp4' });
    Object.defineProperty(file, 'size', { value: MULTIPART_THRESHOLD_BYTES });
    writeSavedMultipartSession(`${MULTIPART_STORAGE_PREFIX}library:new:::${file.name}:${file.size}:${file.lastModified}`, {
      uploadId: 'old-upload', partSize: 8388608, totalParts: 7, expiresAt: new Date(Date.now() + 900000).toISOString(),
    });
    const current = captureUploadOwner({ current: true });
    const batch = uploadLibraryBatch([file], current, { image: false, onUploaded: vi.fn() });
    await vi.waitFor(() => expect(network.mock.calls[1]?.[0]).toMatch(/old-upload\/parts$/));
    owner = 'b';
    await studioApiFetch(apiUrl('account/summary'));
    expect(readPrivateView().owner).toBe('b');
    expect(current()).toBe(false);
    parts.resolve(new Response(null, { status: 404 }));
    await batch;
    expect(tickets).toEqual([]);
  } finally {
    dispose();
    setPrivateSwrIdentity(null);
    setCachedCloudDisklessMode(null);
    vi.unstubAllGlobals();
  }
});
