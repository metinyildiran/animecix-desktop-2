import React, { useState, useMemo } from 'react';
import { useLibraryData } from '../hooks/useLibraryData';
import { SearchBar } from './SearchBar';
import { AnimeGrid } from './AnimeGrid';
import { EmptyState } from './EmptyState';

export function LibraryApp() {
  const { animes, loading, error, refresh } = useLibraryData();
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedAnime, setExpandedAnime] = useState<string | null>(null);

  const filteredAnimes = useMemo(() => {
    if (!searchQuery.trim()) return animes;
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    return animes.filter((a) => a.animeTitle.toLocaleLowerCase('tr').includes(q));
  }, [animes, searchQuery]);

  const handleCardClick = (animeTitle: string) => {
    setExpandedAnime((prev) => (prev === animeTitle ? null : animeTitle));
  };

  const handleDeleteEpisode = async (episodeId: string, source: 'download' | 'cache') => {
    if (source === 'download') {
      await window.animecix?.deleteDownload(episodeId);
    } else {
      await window.animecix?.deleteCache(episodeId);
    }
    await refresh(false);
  };

  return (
    <section className="library-page" aria-labelledby="library-title">
      <header className="library-header" >
        <h1 id="library-title">Kütüphane</h1>
        <SearchBar value={searchQuery} onChange={setSearchQuery} />
      </header>
      <main className="library-content">
        {loading ? <div className="library-message" role="status">Kütüphane yükleniyor…</div> : error ? (
          <div className="library-message" role="alert">
            Kütüphane yüklenemedi.
            <div><button onClick={() => void refresh()}>Tekrar dene</button></div>
          </div>
        ) : filteredAnimes.length === 0 ? (
          <EmptyState hasSearch={searchQuery.length > 0} />
        ) : (
          <AnimeGrid
            animes={filteredAnimes}
            expandedAnime={expandedAnime}
            onCardClick={handleCardClick}
            onDeleteEpisode={handleDeleteEpisode}
          />
        )}
      </main>
    </section>
  );
}
