import type { MouseEvent } from 'react';
import { Clock3, Heart, MoreHorizontal, Pause, Play } from 'lucide-react';
import { useAppStore } from '../store';
import type { Track } from '../types';
import { albumIdFor, artistIdFor } from '../lib/collections';
import { formatTime } from '../lib/format';
import { Cover } from './Cover';

interface TrackListProps {
  tracks: Track[];
  contextIds?: string[];
  playlistId?: string;
  showAlbum?: boolean;
  showCover?: boolean;
  showHeader?: boolean;
  className?: string;
}

export function TrackList({
  tracks,
  contextIds,
  playlistId,
  showAlbum = true,
  showCover = true,
  showHeader = true,
  className = '',
}: TrackListProps) {
  const currentTrackId = useAppStore((state) => state.currentTrackId);
  const isPlaying = useAppStore((state) => state.isPlaying);
  const likedIds = useAppStore((state) => state.likedIds);
  const playTrack = useAppStore((state) => state.playTrack);
  const togglePlay = useAppStore((state) => state.togglePlay);
  const toggleLike = useAppStore((state) => state.toggleLike);
  const openContextMenu = useAppStore((state) => state.openContextMenu);

  const ids = contextIds ?? tracks.map((track) => track.id);

  const openMenuAt = (event: MouseEvent<HTMLButtonElement>, track: Track) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    openContextMenu({
      trackId: track.id,
      x: rect.left,
      y: rect.bottom + 6,
      contextIds: ids,
      playlistId,
    });
  };

  const handleRowClick = (event: MouseEvent<HTMLDivElement>, track: Track, active: boolean) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, a')) return;
    if (active) togglePlay();
    else playTrack(track.id, ids);
  };

  if (tracks.length === 0) return null;

  return (
    <div
      className={`track-list ${showAlbum ? '' : 'no-album'} ${showCover ? '' : 'no-cover'} ${className}`}
      role="table"
      aria-label="Список треков"
    >
      {showHeader && (
        <div className="track-head" role="row">
          <span className="track-head-index" role="columnheader" aria-label="Номер">
            #
          </span>
          <span role="columnheader">Трек</span>
          {showAlbum && (
            <span className="track-album-head" role="columnheader">
              Альбом
            </span>
          )}
          <span className="track-like-head" role="columnheader" aria-label="Любимые" />
          <span className="track-time-head" role="columnheader" aria-label="Длительность">
            <Clock3 size={16} />
          </span>
          <span aria-hidden="true" />
        </div>
      )}

      {tracks.map((track, index) => {
        const active = track.id === currentTrackId;
        const liked = likedIds.includes(track.id);
        const albumArtist = track.albumArtist || track.artist;
        const coverSeed = `${albumArtist}|${track.album}`;
        return (
          <div
            key={track.id}
            className={`track-row ${active ? 'is-active' : ''}`}
            role="row"
            data-track-id={track.id}
            data-testid="track-row"
            onClick={(event) => handleRowClick(event, track, active)}
            onContextMenu={(event) => {
              event.preventDefault();
              openContextMenu({
                trackId: track.id,
                x: event.clientX,
                y: event.clientY,
                contextIds: ids,
                playlistId,
              });
            }}
          >
            <div className="track-index" role="cell">
              <button
                type="button"
                className="track-index-btn"
                onClick={(event) => {
                  event.stopPropagation();
                  if (active) togglePlay();
                  else playTrack(track.id, ids);
                }}
                aria-label={
                  active
                    ? isPlaying
                      ? `Пауза: ${track.title}`
                      : `Продолжить: ${track.title}`
                    : `Слушать: ${track.title}`
                }
              >
                {active ? (
                  <span className={`track-eq ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <span className="track-index-number" aria-hidden="true">
                    {index + 1}
                  </span>
                )}
                <span className="track-index-hover" aria-hidden="true">
                  {active && isPlaying ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </span>
              </button>
            </div>

            <div className="track-main" role="cell">
              {showCover && (
                <Cover
                  src={track.coverUrl}
                  alt={`Обложка: ${track.album}`}
                  seed={coverSeed}
                  className="track-cover"
                  decorative
                  fallbackLabel={track.title}
                />
              )}
              <div className="track-text">
                <button
                  type="button"
                  className="track-name"
                  title={track.title}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (active) togglePlay();
                    else playTrack(track.id, ids);
                  }}
                >
                  {track.title}
                </button>
                <a
                  className="track-artist"
                  href={`#/artist/${artistIdFor(track.artist)}`}
                  title={track.artist}
                  onClick={(event) => event.stopPropagation()}
                >
                  {track.artist}
                </a>
              </div>
            </div>

            {showAlbum && (
              <a
                className="track-album"
                role="cell"
                href={`#/album/${albumIdFor(albumArtist, track.album)}`}
                title={track.album}
                onClick={(event) => event.stopPropagation()}
              >
                {track.album}
              </a>
            )}

            <div className="track-like" role="cell">
              <button
                type="button"
                className={`like-btn ${liked ? 'is-liked' : ''}`}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleLike(track.id);
                }}
                aria-label={liked ? `Убрать «${track.title}» из любимых` : `Добавить «${track.title}» в любимые`}
                aria-pressed={liked}
                title={liked ? 'Убрать из любимых' : 'В любимые'}
              >
                <Heart size={17} fill={liked ? 'currentColor' : 'none'} strokeWidth={1.8} />
              </button>
            </div>

            <span className="track-duration" role="cell">
              {formatTime(track.duration)}
            </span>

            <div className="track-more" role="cell">
              <button
                type="button"
                className="more-btn"
                onClick={(event) => openMenuAt(event, track)}
                aria-label={`Действия с треком «${track.title}»`}
                title="Действия"
              >
                <MoreHorizontal size={19} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
