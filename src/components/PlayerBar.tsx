import type { MouseEvent } from 'react';
import { Heart, ListMusic, Maximize2, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../store';
import { artistIdFor } from '../lib/collections';
import { formatTime } from '../lib/format';
import { isIOSDevice } from '../lib/platform';
import { Cover } from './Cover';
import { ProgressSlider, Transport, VolumeControl } from './PlayerControls';

export function PlayerBar() {
  const tracks = useAppStore((state) => state.tracks);
  const currentTrackId = useAppStore((state) => state.currentTrackId);
  const isPlaying = useAppStore((state) => state.isPlaying);
  const currentTime = useAppStore((state) => state.currentTime);
  const duration = useAppStore((state) => state.duration);
  const likedIds = useAppStore((state) => state.likedIds);
  const queueOpen = useAppStore((state) => state.queueOpen);
  const eqEnabled = useAppStore((state) => state.eqEnabled);
  const setNowPlayingOpen = useAppStore((state) => state.setNowPlayingOpen);
  const setQueueOpen = useAppStore((state) => state.setQueueOpen);
  const setEqOpen = useAppStore((state) => state.setEqOpen);
  const toggleLike = useAppStore((state) => state.toggleLike);
  const seekTo = useAppStore((state) => state.seekTo);

  const track = currentTrackId ? tracks.find((item) => item.id === currentTrackId) : undefined;
  if (!track) return null;

  const liked = likedIds.includes(track.id);
  const max = duration > 0 ? duration : track.duration || 0;
  const percent = max > 0 ? Math.min(100, Math.max(0, (currentTime / max) * 100)) : 0;
  const coverSeed = `${track.albumArtist || track.artist}|${track.album}`;

  const openNowPlaying = () => setNowPlayingOpen(true);

  // The whole mini-player is a tap target on a phone; controls keep their own
  // behaviour. Links (artist) also open Now Playing in the mobile layout.
  const handleBarClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea, [role="slider"]')) return;
    openNowPlaying();
  };
  const handleArtistClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches) {
      event.preventDefault();
      openNowPlaying();
    }
  };

  return (
    <footer
      className={`player-bar ${isPlaying ? 'is-playing' : ''}`}
      aria-label="Плеер"
      data-testid="player-bar"
      onClick={handleBarClick}
    >
      <div className="player-mobile-progress" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </div>

      <div className="player-left">
        <button
          type="button"
          className="player-cover-btn"
          onClick={openNowPlaying}
          aria-label="Открыть экран «Сейчас играет»"
          title="Сейчас играет"
        >
          <Cover
            src={track.coverUrl}
            alt={`Обложка: ${track.album}`}
            seed={coverSeed}
            className="player-cover"
            decorative
            fallbackLabel={track.title}
          />
        </button>
        <div className="player-meta">
          <button
            type="button"
            className="player-title"
            onClick={openNowPlaying}
            title={`${track.title} — открыть плеер`}
            data-testid="player-title"
          >
            {track.title}
          </button>
          <a
            className="player-artist"
            href={`#/artist/${artistIdFor(track.artist)}`}
            title={track.artist}
            onClick={handleArtistClick}
          >
            {track.artist}
          </a>
        </div>
        <button
          type="button"
          className={`like-btn player-like ${liked ? 'is-liked' : ''}`}
          onClick={() => toggleLike(track.id)}
          aria-label={liked ? `Убрать «${track.title}» из любимых` : `Добавить «${track.title}» в любимые`}
          aria-pressed={liked}
          title={liked ? 'Убрать из любимых' : 'В любимые'}
        >
          <Heart size={17} fill={liked ? 'currentColor' : 'none'} strokeWidth={1.8} />
        </button>
      </div>

      <div className="player-center">
        <Transport />
        <div className="player-progress">
          <span className="player-time">{formatTime(currentTime)}</span>
          <ProgressSlider
            value={currentTime}
            max={max}
            onChange={seekTo}
            ariaLabel="Позиция воспроизведения"
            className="progress-range"
          />
          <span className="player-time">{formatTime(max)}</span>
        </div>
      </div>

      <div className="player-right">
        <button
          type="button"
          className={`player-icon-btn player-eq-btn ${eqEnabled && !isIOSDevice() ? 'is-active' : ''}`}
          onClick={() => setEqOpen(true)}
          aria-label="Открыть эквалайзер"
          aria-haspopup="dialog"
          title="Эквалайзер и пресеты (E)"
          data-testid="player-eq-btn"
        >
          <SlidersHorizontal size={18} />
        </button>
        <button
          type="button"
          className={`player-icon-btn player-queue-btn ${queueOpen ? 'is-active' : ''}`}
          onClick={() => setQueueOpen(!queueOpen)}
          aria-label="Очередь воспроизведения"
          aria-pressed={queueOpen}
          title="Очередь"
        >
          <ListMusic size={19} />
        </button>
        <VolumeControl />
        <button
          type="button"
          className="player-icon-btn player-expand-btn"
          onClick={openNowPlaying}
          aria-label="Развернуть плеер"
          title="Развернуть плеер"
        >
          <Maximize2 size={17} />
        </button>
      </div>
    </footer>
  );
}
