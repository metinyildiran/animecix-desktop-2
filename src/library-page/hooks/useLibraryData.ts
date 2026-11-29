import { useState, useEffect, useCallback } from 'react';
import type { LibraryAnime, LibraryEpisode } from '../types';

export function useLibraryData() {
  const [animes, setAnimes] = useState<LibraryAnime[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const result = await window.animecix?.getLibraryAnimes();
      setAnimes(result ?? []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { animes, loading, error, refresh };
}

export function useEpisodeData(animeTitle: string | null) {
  const [episodes, setEpisodes] = useState<LibraryEpisode[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchEpisodes = useCallback(() => {
    if (!animeTitle) {
      setEpisodes([]);
      return;
    }
    setLoading(true);
    window.animecix?.getLibraryEpisodes(animeTitle)
      .then((result) => setEpisodes(result ?? []))
      .catch(() => setEpisodes([]))
      .finally(() => setLoading(false));
  }, [animeTitle]);

  useEffect(() => {
    fetchEpisodes();
  }, [fetchEpisodes]);

  return { episodes, loading, refresh: fetchEpisodes };
}
