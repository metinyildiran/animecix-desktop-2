import React, { useState, useMemo } from 'react';
import { useLibraryData } from '../hooks/useLibraryData';
import { SearchBar } from './SearchBar';
import { AnimeGrid } from './AnimeGrid';
import { EmptyState } from './EmptyState';

export function LibraryApp() {
  const { groups, loading, error, refresh } = useLibraryData();
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const filteredGroups = useMemo(() => {
    if (!searchQuery.trim()) return groups;
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    return groups.filter((g) => g.animeTitle.toLocaleLowerCase('tr').includes(q));
  }, [groups, searchQuery]);

  const handleCardClick = (key: string) => {
    setExpandedKey((prev) => (prev === key ? null : key));
  };

  const handleDeleteEpisode = async (episodeId: string, source: 'download' | 'cache') => {
    if (source === 'download') {
      await window.animecix?.deleteDownload(episodeId);
    } else {
      await window.animecix?.deleteCache(episodeId);
    }
    await refresh(true);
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
        ) : filteredGroups.length === 0 ? (
          <EmptyState hasSearch={searchQuery.length > 0} />
        ) : (
          <AnimeGrid
            groups={filteredGroups}
            expandedKey={expandedKey}
            onCardClick={handleCardClick}
            onDeleteEpisode={handleDeleteEpisode}
          />
        )}
      </main>
    </section>
  );
}
