import { useCallback, useRef } from 'react';
import type { AnimecixAPI } from '../../types/animecix-api';

/** Online embeds never report library watch history. */
export function useLibraryWatchProgress(episodeId: string | null) {
  const reported = useRef({ episodeId: '', at: -Infinity });

  return useCallback(async (currentTime: number, duration: number, force = false) => {
    if (!episodeId || currentTime <= 0 || duration <= 0) return;
    const now = performance.now();
    if (!force && reported.current.episodeId === episodeId && now - reported.current.at < 5000) return;
    const api = (window as unknown as { animecix?: AnimecixAPI }).animecix;
    if (!api?.reportLibraryProgress) return;
    reported.current = { episodeId, at: now };
    try {
      await api.reportLibraryProgress(episodeId, currentTime, duration);
    } catch {
      // Retry on the next time update if saving failed.
      if (reported.current.at === now) reported.current.at = -Infinity;
    }
  }, [episodeId]);
}
