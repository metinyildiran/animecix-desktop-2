/**
 * library.ipc.ts -- IPC handler registration for all library channels.
 *
 * Follows the download.ipc.ts pattern: exported function registers handlers,
 * receives dependencies via parameters.
 *
 * Channels:
 *   library:getAnimes    -- returns all anime groupings from StorageService
 *   library:getEpisodes  -- returns episodes for a specific anime
 *   library:show         -- shows the library BrowserView overlay
 *   library:hide         -- hides the library BrowserView overlay
 *   library:playEpisode  -- hides library, navigates mainWindow to tau-player, sends initVideoData
 */

import { ipcMain, BrowserWindow, net, app } from 'electron';
import { StorageService } from '../storage/StorageService';
import { LibraryManager } from './LibraryManager';
import { isEpisodeWatched } from './watch-progress';
import { pruneMissingDownloads } from '../download/prune-missing';
import { buildLibraryGroups } from './library-groups';
import type { Video, SkipMeta } from '../player-page/types';
import path from 'node:path';
import fs from 'node:fs';
import log from 'electron-log';

interface OfflineNavigation {
  prevEpisodeId: string | null;
  nextEpisodeId: string | null;
  episodeTitle: string;
  seasonNumber: string;
  episodeNumber: string;
  resumeTime?: number;
  startPaused?: boolean;
}

interface PendingOfflineData {
  video: Video;
  skipMeta: SkipMeta | null;
  navigation: OfflineNavigation;
}

let pendingOfflineData: PendingOfflineData | null = null;

export function registerLibraryIpc(
  mainWindow: BrowserWindow,
  storage: StorageService,
  libraryManager: LibraryManager,
  downloadsDir: string,
): void {
  let playingEpisodeId: string | null = null;
  let playerUrl: string | null = null;
  let pendingPlayerReturn: { url: string; hold: boolean } | null = null;
  type RecentPlayback = { title: string; detail: string; url?: string; episodeId?: string; time?: number; previous?: string; next?: string };
  const recentKey = 'playback.recent';
  let recent: RecentPlayback | null = null;
  try {
    const saved: RecentPlayback | null = JSON.parse(storage.getSetting(recentKey) ?? 'null');
    if (saved && typeof saved.title === 'string' && typeof saved.detail === 'string') {
      if (typeof saved.episodeId === 'string' && saved.episodeId) {
        recent = saved;
      } else if (typeof saved.url === 'string') {
        const origin = new URL(import.meta.env.VITE_SITE_URL).origin;
        const isSiteUrl = (url: string) => URL.canParse(url) && new URL(url).origin === origin;
        if (isSiteUrl(saved.url)) {
          recent = {
            ...saved,
            previous: saved.previous && isSiteUrl(saved.previous) ? saved.previous : undefined,
            next: saved.next && isSiteUrl(saved.next) ? saved.next : undefined,
          };
        }
      }
    }
  } catch { /* A corrupt setting should not prevent startup. */ }

  const remember = (entry: RecentPlayback) => {
    recent = entry;
    storage.setSetting(recentKey, JSON.stringify(entry));
  };
  const trustedTopFrame = (event: Electron.IpcMainInvokeEvent) =>
    event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame;

  ipcMain.handle('playback:getRecent', event => trustedTopFrame(event) ? recent : null);
  ipcMain.handle('playback:rememberOnline', (event, title: string, detail: string, previous?: string, next?: string) => {
    if (!trustedTopFrame(event) || typeof title !== 'string' || typeof detail !== 'string') return;
    const url = new URL(event.senderFrame.url);
    if (url.origin !== new URL(import.meta.env.VITE_SITE_URL).origin
      && !(import.meta.env.DEV && url.origin === 'http://localhost:4200')) return;
    const titlePrefix = /^\/titles\/\d+\//.exec(url.pathname)?.[0];
    const episodeLink = (path?: string) => typeof path === 'string'
      && titlePrefix && path.startsWith(titlePrefix)
      && /^\/titles\/\d+\/season\/\d+\/episode\/\d+\/?$/.test(path)
      ? new URL(path, url.origin).href : undefined;
    remember({ title: title.slice(0, 200), detail: detail.slice(0, 100), url: url.href,
      previous: episodeLink(previous), next: episodeLink(next) });
  });
  ipcMain.handle('playback:claimReturn', event => {
    if (!trustedTopFrame(event) || !pendingPlayerReturn || event.senderFrame.url !== pendingPlayerReturn.url) return null;
    const mode = { hold: pendingPlayerReturn.hold };
    pendingPlayerReturn = null;
    return mode;
  });
  ipcMain.handle('playback:returnToRecent', async (event, action: 'play' | 'open' | 'previous' | 'next' = 'play') => {
    if (!trustedTopFrame(event) || !recent) return;
    const sameEpisode = action === 'play' || action === 'open';
    if (!sameEpisode && action !== 'next' && action !== 'previous') return;
    const target = sameEpisode ? recent.episodeId ?? recent.url : recent[action];
    if (!target) return;
    if (recent.episodeId) {
      await playEpisode(target, sameEpisode ? recent.time : 0, action === 'open');
    } else {
      pendingPlayerReturn = { url: target, hold: action === 'open' };
      try { await mainWindow.loadURL(target); }
      catch (error) { pendingPlayerReturn = null; throw error; }
    }
  });

  ipcMain.handle('library:progress', (event, episodeId: string, currentTime: number, duration: number) => {
    // Only the top-level player launched from this library may report progress.
    if (event.sender !== mainWindow.webContents
      || event.senderFrame !== mainWindow.webContents.mainFrame
      || event.senderFrame?.url !== playerUrl
      || typeof episodeId !== 'string'
      || episodeId !== playingEpisodeId
      || !Number.isFinite(currentTime) || !Number.isFinite(duration)
      || duration <= 0 || currentTime <= 0 || currentTime > duration + 1) return;
    const animeTitle = storage.getAnimeTitleForEpisode(episodeId);
    if (recent?.episodeId === episodeId) remember({ ...recent, time: currentTime });
    if (animeTitle) storage.setSetting('library.resume:' + animeTitle, JSON.stringify({ episodeId, currentTime }));
    if (isEpisodeWatched(currentTime, duration)) storage.markLibraryEpisodeWatched(episodeId);
  });

  ipcMain.handle('library:getAnimes', async () => {
    return storage.getLibraryAnimes();
  });

  ipcMain.handle('library:getEpisodes', async (_event, animeTitle: string) => {
    return storage.getLibraryEpisodes(animeTitle);
  });

  // UX-ROADMAP step 13: grouped by title_id with watch state + "Sıradaki bölüm".
  ipcMain.handle('library:getGroups', async () =>
    buildLibraryGroups(storage.getLibraryRows(), new Set(storage.getAutoDownloadTitleIds())));

  // Resume point for the offline player ("Devam et").
  ipcMain.handle('offline:getProgress', async (_event, episodeId: unknown) =>
    typeof episodeId === 'string' ? storage.getWatchProgress(episodeId) : null);

  ipcMain.handle('library:show', async () => {
    playingEpisodeId = null;
    // Freshen the library first: drop records whose video file was deleted
    // manually, so the overlay never shows episodes that no longer exist.
    pruneMissingDownloads(storage, downloadsDir);
    libraryManager.show();
  });

  ipcMain.handle('library:hide', async () => {
    playingEpisodeId = null;
    libraryManager.hide();
  });

  ipcMain.handle('downloads:show', async () => {
    playingEpisodeId = null;
    pruneMissingDownloads(storage, downloadsDir);
    libraryManager.show('downloads');
  });

  ipcMain.handle('library:getOfflineVideoData', async () => {
    const data = pendingOfflineData;
    pendingOfflineData = null;
    return data;
  });

  const playEpisode = async (episodeId: string, resumeTime = 0, startPaused = false) => {
    libraryManager.deactivate();

    // Step 2: Build offline video and subtitle URLs
    const offlineUrl = `animecix-offline://episode/${episodeId}/video`;

    // Gather subtitle languages from download or cache metadata
    const subtitles: { language: string; url: string; name: string; id: number }[] = [];
    const dl = storage.getDownloadById(episodeId);
    if (dl && dl.status === 'completed' && dl.subUrls) {
      for (const sub of dl.subUrls) {
        subtitles.push({
          language: sub.language,
          url: `animecix-offline://episode/${episodeId}/sub/${sub.language}`,
          name: sub.language,
          id: 0,
        });
      }
    } else {
      const cached = storage.getCacheEntry(episodeId);
      if (cached && cached.subPaths) {
        try {
          const subPaths = JSON.parse(cached.subPaths) as { language: string; path: string }[];
          for (const sub of subPaths) {
            subtitles.push({
              language: sub.language,
              url: `animecix-offline://episode/${episodeId}/sub/${sub.language}`,
              name: sub.language,
              id: 0,
            });
          }
        } catch {
          // Malformed subPaths -- play without subtitles
        }
      }
    }

    // Step 3: Navigate mainWindow to tau-player with offline path.
    // tau-player:// is a local protocol -- works without network.
    // The "/embed/offline" path is a dummy -- the player will receive real
    // data via initVideoData message below (same pattern as Angular's loadOfflineVideo).
    if (!mainWindow.isDestroyed()) {
      // Build navigation info (prev/next episode) and episode metadata
      let prevEpisodeId: string | null = null;
      let nextEpisodeId: string | null = null;
      let episodeTitle = '';
      let seasonNum = '';
      let episodeNum = '';
      const animeTitle = storage.getAnimeTitleForEpisode(episodeId);
      if (animeTitle) {
        episodeTitle = animeTitle;
        const episodes = storage.getLibraryEpisodes(animeTitle);
        const idx = episodes.findIndex((e) => e.episodeId === episodeId);
        if (idx >= 0) {
          seasonNum = episodes[idx].seasonNumber;
          episodeNum = episodes[idx].episodeNumber;
          if (idx > 0) prevEpisodeId = episodes[idx - 1].episodeId;
          if (idx < episodes.length - 1) nextEpisodeId = episodes[idx + 1].episodeId;
        }
      }

      pendingOfflineData = {
        video: {
          _id: episodeId,
          urls: [{ label: '720p', url: offlineUrl, size: 0 }],
          subs: subtitles,
          duration: 0,
          title_id: '',
          season_number: seasonNum,
          episode_number: episodeNum,
          translator: '',
        },
        skipMeta: null,
        navigation: { prevEpisodeId, nextEpisodeId, episodeTitle, seasonNumber: seasonNum, episodeNumber: episodeNum, resumeTime, startPaused },
      };
      remember({ title: episodeTitle || 'Çevrimdışı oynatma', detail: episodeNum ? `Bölüm ${episodeNum}` : '', episodeId, time: resumeTime, previous: prevEpisodeId ?? undefined, next: nextEpisodeId ?? undefined });
      const { getPlayerBaseUrl } = await import('../player/tau-localhost');
      const base = getPlayerBaseUrl();
      playingEpisodeId = episodeId;
      playerUrl = base ? `${base}/embed/offline` : 'tau-player://bundle/embed/offline';
      await mainWindow.loadURL(playerUrl);
      log.info(`[library] Playing offline episode: ${episodeId}`);
    }
  };

  ipcMain.handle('library:playEpisode', (_event, episodeId: string) => playEpisode(episodeId));
  ipcMain.handle('library:continueAnime', async (_event, animeTitle: string) => {
    if (typeof animeTitle !== 'string') return;
    const episodes = storage.getLibraryEpisodes(animeTitle)
      .filter(item => storage.getEpisodeVideoPaths(item.episodeId)
        || storage.getDownloadById(item.episodeId)?.status === 'completed'
        || storage.getCacheEntry(item.episodeId));
    if (!episodes.length) throw new Error('No playable episodes');
    let saved: { episodeId?: string; currentTime?: number } | null = null;
    try { saved = JSON.parse(storage.getSetting('library.resume:' + animeTitle) ?? 'null'); }
    catch { /* A damaged setting should not prevent playback. */ }
    const previous = episodes.find(item => item.episodeId === saved?.episodeId);
    const lastWatched = episodes.filter(item => item.watched)
      .sort((a, b) => (b.watchedAt ?? 0) - (a.watchedAt ?? 0))[0];
    const episode = previous ?? lastWatched ?? episodes[0];
    await playEpisode(episode.episodeId, previous && Number.isFinite(saved?.currentTime) ? saved?.currentTime : 0);
  });
}

/**
 * downloadPoster -- Downloads a poster image to userData/posters/{episodeId}.jpg.
 *
 * Per D-08: Poster images are saved locally so the library can display them offline.
 * Per T-07-04: Only HTTPS URLs are allowed to prevent SSRF.
 *
 * @param posterUrl - The HTTPS URL of the poster image
 * @param episodeId - Used as the filename (sanitized by SQLite lookup, not user-controlled path)
 * @returns The local file path if successful, empty string on failure (non-fatal)
 */
export async function downloadPoster(
  posterUrl: string,
  episodeId: string,
): Promise<string> {
  if (!posterUrl || !posterUrl.startsWith('https://')) return '';

  const postersDir = path.join(app.getPath('userData'), 'posters');
  if (!fs.existsSync(postersDir)) {
    fs.mkdirSync(postersDir, { recursive: true });
  }

  const posterPath = path.join(postersDir, `${episodeId}.jpg`);
  if (fs.existsSync(posterPath)) return posterPath; // idempotent

  try {
    const res = await net.fetch(posterUrl);
    if (!res.ok) return '';
    const buf = await res.arrayBuffer();
    fs.writeFileSync(posterPath, Buffer.from(buf));
    return posterPath;
  } catch {
    return ''; // non-fatal -- library shows placeholder if poster missing
  }
}
