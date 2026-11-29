import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type { StorageService } from '../../src/storage/StorageService';
import type { LibraryManager } from '../../src/library/LibraryManager';
import { registerLibraryIpc } from '../../src/library/library.ipc';

const handlers = vi.hoisted(() => new Map<string, (...args: any[]) => any>());
vi.mock('electron', () => ({
  ipcMain: { handle: (name: string, handler: (...args: any[]) => any) => handlers.set(name, handler) },
}));
vi.mock('electron-log', () => ({ default: { info: vi.fn() } }));
vi.mock('../../src/download/prune-missing', () => ({ pruneMissingDownloads: vi.fn() }));
vi.mock('../../src/player/tau-localhost', () => ({ getPlayerBaseUrl: () => 'http://tau-player.localhost:7347' }));

describe('library progress IPC', () => {
  const frame = { url: '' };
  const webContents = { mainFrame: frame };
  const storage = {
    markLibraryEpisodeWatched: vi.fn(),
    getSetting: vi.fn(),
    setSetting: vi.fn(),
    getEpisodeVideoPaths: vi.fn(() => ({ videoPath: 'episode.mp4', subPaths: '[]' })),
    getLibraryEpisodes: vi.fn(() => [
      { episodeId: 'episode-1', seasonNumber: '1', episodeNumber: '1', watched: false },
      { episodeId: 'episode-2', seasonNumber: '1', episodeNumber: '2', watched: false },
    ]),
    getDownloadById: () => null,
    getCacheEntry: () => null,
    getAnimeTitleForEpisode: vi.fn<() => string | null>(() => null),
  };
  const manager = { deactivate: vi.fn(), show: vi.fn(), hide: vi.fn() };
  const win = {
    webContents,
    isDestroyed: () => false,
    loadURL: async (url: string) => { frame.url = url; },
  };
  const event = { sender: webContents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const report = (id = 'episode-1', time = 900, duration = 1000, sender = event) =>
    handlers.get('library:progress')!(sender, id, time, duration);

  beforeEach(async () => {
    handlers.clear();
    vi.clearAllMocks();
    storage.getAnimeTitleForEpisode.mockReturnValue(null);
    storage.getSetting.mockReturnValue(null);
    registerLibraryIpc(win as unknown as BrowserWindow, storage as unknown as StorageService,
      manager as unknown as LibraryManager, '');
    await handlers.get('library:playEpisode')!(event, 'episode-1');
  });

  it('only marks the playing library episode at the threshold', () => {
    report('episode-1', 899);
    report('other-episode');
    expect(storage.markLibraryEpisodeWatched).not.toHaveBeenCalled();
    report();
    expect(storage.markLibraryEpisodeWatched).toHaveBeenCalledExactlyOnceWith('episode-1');
  });

  it('ignores online pages and embedded frames', () => {
    report('episode-1', 900, 1000, { ...event, senderFrame: { url: frame.url } } as IpcMainInvokeEvent);
    frame.url = 'https://animecix.tv';
    report();
    expect(storage.markLibraryEpisodeWatched).not.toHaveBeenCalled();
  });

  it('ignores stale reports after returning to the library', async () => {
    await handlers.get('library:show')!(event);
    report();
    expect(storage.markLibraryEpisodeWatched).not.toHaveBeenCalled();
  });

  it('tracks the next episode independently', async () => {
    report();
    await handlers.get('library:playEpisode')!(event, 'episode-2');
    report();
    expect(storage.markLibraryEpisodeWatched).toHaveBeenCalledTimes(1);
    report('episode-2');
    expect(storage.markLibraryEpisodeWatched).toHaveBeenLastCalledWith('episode-2');
  });

  it('saves partial progress and resumes that episode from the anime card', async () => {
    storage.getAnimeTitleForEpisode.mockReturnValue('Anime');
    await handlers.get('library:playEpisode')!(event, 'episode-2');
    report('episode-2', 225);
    const saved = JSON.stringify({ episodeId: 'episode-2', currentTime: 225 });
    expect(storage.setSetting).toHaveBeenCalledWith('library.resume:Anime', saved);
    expect(storage.markLibraryEpisodeWatched).not.toHaveBeenCalled();
    storage.getSetting.mockReturnValue(saved);
    await handlers.get('library:continueAnime')!(event, 'Anime');
    expect(await handlers.get('library:getOfflineVideoData')!()).toMatchObject({
      video: { _id: 'episode-2' },
      navigation: { resumeTime: 225 },
    });
  });

  it('starts at the first playable episode without history', async () => {
    await handlers.get('library:continueAnime')!(event, 'Anime');
    expect(await handlers.get('library:getOfflineVideoData')!()).toMatchObject({
      video: { _id: 'episode-1' },
      navigation: { resumeTime: 0 },
    });
  });

  it('keeps the latest offline episode after leaving the player and restores its position', async () => {
    report('episode-1', 225);
    await handlers.get('library:show')!(event);
    expect(handlers.get('playback:getRecent')!(event)).toMatchObject({ episodeId: 'episode-1', time: 225 });
    await handlers.get('playback:returnToRecent')!(event);
    expect(await handlers.get('library:getOfflineVideoData')!()).toMatchObject({
      video: { _id: 'episode-1' },
      navigation: { resumeTime: 225 },
    });
  });

  it('can reopen the latest episode at the saved position without autoplay', async () => {
    report('episode-1', 225);
    await handlers.get('library:show')!(event);
    await handlers.get('playback:returnToRecent')!(event, 'open');
    expect(await handlers.get('library:getOfflineVideoData')!()).toMatchObject({
      video: { _id: 'episode-1' },
      navigation: { resumeTime: 225, startPaused: true },
    });
  });

  it('restores the mini player after the app starts again', () => {
    report('episode-1', 225);
    const saved = storage.setSetting.mock.calls.filter(([key]) => key === 'playback.recent').at(-1)?.[1];
    expect(saved).toBeDefined();
    storage.getSetting.mockReturnValue(saved);
    registerLibraryIpc(win as unknown as BrowserWindow, storage as unknown as StorageService,
      manager as unknown as LibraryManager, '');
    expect(handlers.get('playback:getRecent')!(event)).toMatchObject({ episodeId: 'episode-1', time: 225 });
  });
});
