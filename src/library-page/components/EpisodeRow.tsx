import React, { useState } from 'react';
import { DeleteConfirmation, TrashIcon } from './DeleteConfirmation';
import { episodeLabel, type LibraryGroupEpisode } from '../types';
import { TypeBadge } from './TypeBadge';

interface Props {
  episode: LibraryGroupEpisode;
  onDelete: (episodeId: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function EpisodeRow({ episode, onDelete }: Props) {
  const handlePlay = async () => {
    await window.animecix?.playOfflineEpisode(episode.episodeId);
  };

  const [confirming, setConfirming] = useState(false);

  const label = episodeLabel(episode);
  const watched = episode.state === 'watched';

  return (
    <div
      style={{
        height: 48, padding: '0 16px',
        display: 'flex', alignItems: 'center', gap: 12,
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        fontSize: 14, fontWeight: 400,
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.04)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = '';
      }}
    >
      <TypeBadge source={episode.source} />

      <span style={{ fontWeight: 600, fontSize: 14, minWidth: 70, opacity: watched ? 0.6 : 1 }}>
        {label}
        {watched && (
          <svg
            role="img" aria-label="İzlendi"
            width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2.5"
            style={{ color: '#4ade80', marginLeft: 6, verticalAlign: 'middle' }}
          >
            <title>İzlendi</title>
            <path d="m5 12 4 4L19 6" />
          </svg>
        )}
      </span>

      {episode.state === 'in_progress' && (
        <span
          title={`%${Math.round(episode.progress * 100)} izlendi`}
          style={{ width: 56, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}
        >
          <span style={{ display: 'block', width: `${Math.round(episode.progress * 100)}%`, height: '100%', background: 'var(--accent)' }} />
        </span>
      )}
      {episode.autoDownloaded && (
        <span title="Otomatik indirildi" style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 700 }}>OTO</span>
      )}

      <span style={{
        flex: 1, color: 'var(--text-muted)',
        fontSize: 13, fontWeight: 400,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {episode.translator}
      </span>

      <span style={{
        color: 'var(--text-muted)', fontSize: 13, fontWeight: 400,
        minWidth: 60, textAlign: 'right',
      }}>
        {formatBytes(episode.sizeBytes)}
      </span>

      <button
        onClick={handlePlay}
        style={{
          background: 'var(--accent)', color: '#fff',
          fontSize: 13, fontWeight: 600, lineHeight: '1.4',
          padding: '6px 12px', borderRadius: 4,
          marginLeft: 8,
        }}
      >
        {episode.state === 'in_progress' ? 'Devam et' : 'İzle'}
      </button>

      <button
        onClick={() => setConfirming(true)}
        aria-label={`${label} kaydını sil`}
        title="Sil"
        style={{
          background: 'transparent', color: 'var(--text-muted)',
          fontSize: 16, lineHeight: '1',
          padding: '4px 8px', borderRadius: 4,
          cursor: 'pointer',
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#ef4444'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)'; }}
      >
        <TrashIcon />
      </button>
      {confirming && <DeleteConfirmation title={`${episode.animeTitle} · ${label}`} source={episode.source} onConfirm={() => onDelete(episode.episodeId)} onClose={() => setConfirming(false)} />}
    </div>
  );
}
