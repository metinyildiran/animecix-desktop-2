import { useEffect, useRef, useState } from 'react';
import type { Video } from '../types';
import type { OfflineNavigation } from '../hooks/useVideoData';
import { postToParent } from '../hooks/useParentMessages';
import type { AnimecixAPI } from '../../types/animecix-api';

interface Episode {
  key: string;
  season: string;
  number: string;
  label: string;
  downloaded: boolean;
  watched: boolean;
}

interface Props {
  video: Video;
  offline: OfflineNavigation | null;
  beforeNavigate: () => Promise<void>;
}

export function EpisodeBar({ video, offline, beforeNavigate }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [error, setError] = useState('');
  const desktop = (window as unknown as { animecix?: AnimecixAPI }).animecix;

  useEffect(() => {
    let active = true;
    if (offline) {
      if (open) {
        setError('');
        void desktop?.getLibraryEpisodes(offline.episodeTitle).then(items => {
          if (!active) return;
          setEpisodes(items.filter(item => item.sizeBytes > 0 || item.episodeId === video._id).map(item => ({
            key: item.episodeId, season: item.seasonNumber, number: item.episodeNumber,
            label: '', downloaded: item.source === 'download', watched: item.watched,
          })));
        }).catch(() => { if (active) setError('Bölüm listesi yüklenemedi.'); });
      }
      return () => { active = false; };
    }

    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.action !== 'animecix:episode-list-result') return;
      if (Array.isArray(event.data.episodes)) setEpisodes(event.data.episodes);
    };
    window.addEventListener('message', receive);
    postToParent('animecix:episode-list');
    return () => window.removeEventListener('message', receive);
  }, [desktop, offline, open, video._id]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (container.current && !event.composedPath().includes(container.current)) setOpen(false);
    };
    const closeOnBlur = () => setOpen(false);
    document.addEventListener('pointerdown', closeOutside, true);
    window.addEventListener('blur', closeOnBlur);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      window.removeEventListener('blur', closeOnBlur);
    };
  }, [open]);

  const select = async (key: string) => {
    if (offline) {
      try {
        await beforeNavigate();
        await desktop?.playOfflineEpisode(key);
      } catch { setError('Bölüm açılamadı.'); }
    } else {
      postToParent('animecix:select-episode', { key });
    }
  };

  const season = offline?.seasonNumber || video.season_number;
  const number = offline?.episodeNumber || video.episode_number;
  const isCurrent = (episode: Episode) => offline ? episode.key === video._id
    : Number(episode.season) === Number(season) && Number(episode.number) === Number(number);

  return <div ref={container} className="episode-dock" onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); }
  }}>
    {open && <section id="episode-queue" className="episode-queue" aria-label="Bölüm listesi">
      <header><strong>Bölümler</strong><button aria-label="Listeyi kapat" onClick={() => setOpen(false)}>×</button></header>
      {error && <p role="alert">{error}</p>}
      {!episodes.length && !error && <p>{offline ? 'Kütüphanede bölüm bulunamadı.' : 'Bu sayfada bölüm bağlantısı bulunamadı.'}</p>}
      <ol>{[...episodes].sort((a, b) => Number(a.season) - Number(b.season) || Number(a.number) - Number(b.number)).map(item => (
        <li key={item.key}>
          <button aria-current={isCurrent(item) || undefined} onClick={() => { if (!isCurrent(item)) { setOpen(false); void select(item.key); } }}>
            <span>{item.season ? 'S' + item.season + ' · ' : ''}Bölüm {item.number}{item.label && ' · ' + item.label}</span>
            <span className="episode-flags">
              {item.downloaded && <span role="img" aria-label="İndirildi" title="İndirildi">↓</span>}
              {item.watched && <span role="img" aria-label="İzlendi" title="İzlendi">✓</span>}
            </span>
          </button>
        </li>
      ))}</ol>
    </section>}
    <button type="button" className="episode-list-toggle" aria-label="Bölümler" title="Bölümler" aria-expanded={open} aria-controls={open ? 'episode-queue' : undefined} onClick={() => setOpen(value => !value)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
      </svg>
    </button>
  </div>;
}
