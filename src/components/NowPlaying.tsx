import { useEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Heart, ImagePlus, ListMusic, ListPlus, SkipForward, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../store';
import { albumIdFor, artistIdFor } from '../lib/collections';
import { formatTime } from '../lib/format';
import { paletteCssVars } from '../lib/cover';
import { getTrackQuality } from '../lib/quality';
import { isIOSDevice } from '../lib/platform';
import { Cover } from './Cover';
import { ProgressSlider, Transport, VolumeControl } from './PlayerControls';

/**
 * Gestures for the full-screen player: swipe down to collapse, swipe right to
 * open the queue. Upward/left gestures and internal scrolling are left to the
 * browser. The close and queue buttons stay available as accessible fallbacks.
 */
function useNowPlayingGestures(
  open: boolean,
  onClose: (open: boolean) => void,
  onOpenQueue: (open: boolean) => void,
) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(0);

  useEffect(() => {
    const root = sheetRef.current;
    if (!open || !root) return;

    let active = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let deltaY = 0;
    let deltaX = 0;
    let axis: 'x' | 'y' | null = null;
    let closeTimer = 0;
    let settleTimer = 0;
    let queueTimer = 0;
    const scrollBody = () => root.querySelector<HTMLElement>('.np-body');

    const onStart = (event: TouchEvent) => {
      // A fresh touch is a new intent; don't suppress its click because of a
      // previous swipe gesture.
      suppressClickRef.current = 0;
      if (event.touches.length !== 1) {
        active = false;
        return;
      }
      const target = event.target as Element | null;
      if (target?.closest('input, textarea, select, [role="slider"], .range, .progress-range')) {
        active = false;
        return;
      }
      const touch = event.touches[0];
      active = true;
      dragging = false;
      axis = null;
      startX = touch.clientX;
      startY = touch.clientY;
      lastY = touch.clientY;
      lastX = touch.clientX;
      lastT = performance.now();
      velocity = 0;
      deltaY = 0;
      deltaX = 0;
      window.clearTimeout(settleTimer);
    };

    const onMove = (event: TouchEvent) => {
      if (!active || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!axis) {
        // Swipe right opens the queue; swipe down pulls the sheet. Upward,
        // leftward and mostly-vertical scrolling stays with the browser.
        if (dx >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          axis = 'x';
        } else if (dy >= 8 && dy > Math.abs(dx)) {
          if ((scrollBody()?.scrollTop ?? 0) > 0) {
            active = false;
            return;
          }
          axis = 'y';
        } else {
          return;
        }
        dragging = true;
        // Once a drag starts, disable the opening CSS animation on this mount.
        root.classList.add('is-interacted', 'is-dragging');
        root.style.transition = 'none';
      }
      if (event.cancelable) event.preventDefault();
      const now = performance.now();
      const elapsed = now - lastT;
      if (axis === 'x') {
        if (elapsed > 0) velocity = (touch.clientX - lastX) / elapsed;
        lastX = touch.clientX;
        lastT = now;
        deltaX = Math.max(0, dx);
        root.style.transform = `translate3d(${deltaX}px, 0, 0)`;
      } else {
        if (elapsed > 0) velocity = (touch.clientY - lastY) / elapsed;
        lastY = touch.clientY;
        lastT = now;
        deltaY = Math.max(0, dy);
        root.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      }
    };

    const finish = (cancelled: boolean) => {
      if (!active) return;
      active = false;
      if (!dragging) return;
      dragging = false;
      root.classList.remove('is-dragging');
      if (axis === 'x') {
        const thresholdX = Math.max(64, Math.min(120, window.innerWidth * 0.18));
        const shouldOpenQueue = !cancelled && (deltaX >= thresholdX || (deltaX > 28 && velocity > 0.5));
        suppressClickRef.current = performance.now() + 400;
        root.style.transition = 'transform 0.2s cubic-bezier(0.22, 0.8, 0.36, 1)';
        root.style.transform = 'translate3d(0, 0, 0)';
        settleTimer = window.setTimeout(() => {
          if (!root.isConnected) return;
          root.style.transition = '';
          root.style.transform = '';
        }, 260);
        if (shouldOpenQueue) {
          queueTimer = window.setTimeout(() => onOpenQueue(true), 60);
        }
        return;
      }
      const threshold = Math.max(84, Math.min(140, window.innerHeight * 0.14));
      const shouldClose = !cancelled && (deltaY >= threshold || (deltaY > 36 && velocity > 0.55));
      if (shouldClose) {
        suppressClickRef.current = performance.now() + 400;
        window.clearTimeout(settleTimer);
        root.style.transition = 'transform 0.2s cubic-bezier(0.22, 0.8, 0.36, 1)';
        root.style.transform = 'translate3d(0, 105%, 0)';
        closeTimer = window.setTimeout(() => onClose(false), 200);
      } else {
        root.style.transition = 'transform 0.24s cubic-bezier(0.2, 0.9, 0.25, 1)';
        root.style.transform = 'translate3d(0, 0, 0)';
        settleTimer = window.setTimeout(() => {
          if (!root.isConnected) return;
          root.style.transition = '';
          root.style.transform = '';
        }, 260);
      }
    };

    const onEnd = () => finish(false);
    const onCancel = () => finish(true);

    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchmove', onMove, { passive: false });
    root.addEventListener('touchend', onEnd, { passive: true });
    root.addEventListener('touchcancel', onCancel, { passive: true });

    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(settleTimer);
      window.clearTimeout(queueTimer);
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onCancel);
      root.classList.remove('is-dragging');
      root.style.transition = '';
      root.style.transform = '';
    };
  }, [open, onClose, onOpenQueue]);

  return { sheetRef, suppressClickRef };
}

export function NowPlaying() {
  const open = useAppStore((state) => state.nowPlayingOpen);
  const tracks = useAppStore((state) => state.tracks);
  const currentTrackId = useAppStore((state) => state.currentTrackId);
  const queue = useAppStore((state) => state.queue);
  const queueIndex = useAppStore((state) => state.queueIndex);
  const repeat = useAppStore((state) => state.repeat);
  const isPlaying = useAppStore((state) => state.isPlaying);
  const currentTime = useAppStore((state) => state.currentTime);
  const duration = useAppStore((state) => state.duration);
  const likedIds = useAppStore((state) => state.likedIds);
  const eqEnabled = useAppStore((state) => state.eqEnabled);
  const setNowPlayingOpen = useAppStore((state) => state.setNowPlayingOpen);
  const setQueueOpen = useAppStore((state) => state.setQueueOpen);
  const setEqOpen = useAppStore((state) => state.setEqOpen);
  const toggleLike = useAppStore((state) => state.toggleLike);
  const openPlaylistPicker = useAppStore((state) => state.openPlaylistPicker);
  const openCoverEditor = useAppStore((state) => state.openCoverEditor);
  const seekTo = useAppStore((state) => state.seekTo);
  const jumpToQueueIndex = useAppStore((state) => state.jumpToQueueIndex);
  const { sheetRef, suppressClickRef } = useNowPlayingGestures(open, setNowPlayingOpen, setQueueOpen);

  if (!open || !currentTrackId) return null;
  const track = tracks.find((item) => item.id === currentTrackId);
  if (!track) return null;

  const liked = likedIds.includes(track.id);
  const max = duration > 0 ? duration : track.duration || 0;
  const coverSeed = `${track.albumArtist || track.artist}|${track.album}`;
  const quality = getTrackQuality(track);
  let nextIndex = -1;
  if (queueIndex >= 0 && queueIndex < queue.length - 1) nextIndex = queueIndex + 1;
  else if (repeat === 'all' && queue.length > 0) nextIndex = 0;
  const nextTrack =
    nextIndex >= 0 && queue[nextIndex] !== track.id
      ? tracks.find((item) => item.id === queue[nextIndex])
      : undefined;
  const upcomingCount = Math.max(0, queue.length - queueIndex - 1);

  const style = {
    ...paletteCssVars(coverSeed),
    '--np-bg': track.coverUrl ? `url("${track.coverUrl}")` : 'none',
  } as CSSProperties;

  return createPortal(
    <div
      ref={sheetRef}
      className="now-playing"
      role="dialog"
      aria-modal="true"
      aria-label="Сейчас играет"
      style={style}
      data-testid="now-playing"
      onClickCapture={(event) => {
        if (performance.now() < suppressClickRef.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div className="np-backdrop" aria-hidden="true" />
      <div className="np-scrim" aria-hidden="true" />
      <div className="np-grain" aria-hidden="true" />

      <header className="np-top">
        <button
          type="button"
          className="np-round-btn"
          onClick={() => setNowPlayingOpen(false)}
          aria-label="Свернуть экран «Сейчас играет»"
          title="Свернуть"
        >
          <ChevronDown size={25} />
        </button>
        <div className="np-eyebrow">
          <span className={`np-eq ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          Сейчас играет
        </div>
        <button
          type="button"
          className="np-queue-pill"
          onClick={() => setQueueOpen(true)}
          aria-label="Открыть очередь"
        >
          <ListMusic size={18} />
          <span>Очередь</span>
          {upcomingCount > 0 && <span className="np-queue-count">{upcomingCount}</span>}
        </button>
      </header>

      <div className="np-body">
        <div className="np-art-column">
          <div className="np-art">
            <div className="np-glow" aria-hidden="true" />
            <div className="np-vinyl" data-playing={isPlaying} aria-hidden="true">
              <span className="np-vinyl-groove np-vinyl-groove-one" />
              <span className="np-vinyl-groove np-vinyl-groove-two" />
              <span className="np-vinyl-label">
                <span />
              </span>
            </div>
            <Cover
              src={track.coverUrl}
              alt={`Обложка альбома «${track.album}»`}
              seed={coverSeed}
              className="np-cover"
              eager
              fallbackLabel={track.title}
            />
          </div>
        </div>

        <div className="np-info-column">
          <div className="np-heading">
            <div className="np-heading-copy">
              <div className="np-topline">
                <a
                  className="np-artist"
                  href={`#/artist/${artistIdFor(track.artist)}`}
                  onClick={() => setNowPlayingOpen(false)}
                  title={track.artist}
                >
                  {track.artist}
                </a>
                <div className="np-actions">
                  <button
                    type="button"
                    className="np-action-btn"
                    onClick={() => openCoverEditor(track.id)}
                    aria-label={`Изменить обложку «${track.title}»`}
                    aria-haspopup="dialog"
                    title="Обложка трека"
                    data-testid="np-cover-btn"
                  >
                    <ImagePlus size={22} />
                  </button>
                  <button
                    type="button"
                    className="np-action-btn"
                    onClick={() => openPlaylistPicker(track.id)}
                    data-testid="np-playlist-btn"
                    aria-label={`Добавить «${track.title}» в плейлист`}
                    title="Добавить в плейлист"
                  >
                    <ListPlus size={22} />
                  </button>
                  <button
                    type="button"
                    className={`like-btn np-like ${liked ? 'is-liked' : ''}`}
                    onClick={() => toggleLike(track.id)}
                    aria-label={liked ? `Убрать «${track.title}» из любимых` : `Добавить «${track.title}» в любимые`}
                    aria-pressed={liked}
                    title={liked ? 'Убрать из любимых' : 'В любимые'}
                  >
                    <Heart size={26} fill={liked ? 'currentColor' : 'none'} strokeWidth={1.6} />
                  </button>
                </div>
              </div>
              <h2 className="np-title" title={track.title}>
                {track.title}
              </h2>
              <a
                className="np-album"
                href={`#/album/${albumIdFor(track.albumArtist || track.artist, track.album)}`}
                onClick={() => setNowPlayingOpen(false)}
                title={track.album}
              >
                {track.album}
                {track.year ? ` · ${track.year}` : ''}
              </a>
              <div className="np-quality">
                {quality.badge && (
                  <span className={`quality-badge quality-${quality.badgeTone}`}>{quality.badge}</span>
                )}
                <span className="np-quality-label">{quality.label}</span>
              </div>
            </div>
          </div>

          <div className="np-progress">
            <ProgressSlider
              value={currentTime}
              max={max}
              onChange={seekTo}
              ariaLabel="Позиция воспроизведения"
              className="np-range"
            />
            <div className="np-times">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(max)}</span>
            </div>
          </div>

          <div className="np-transport">
            <Transport large />
          </div>

          <div className="np-utilities">
            <div className="np-volume-group">
              <VolumeControl large />
              <button
                type="button"
                className={`np-action-btn np-eq-trigger ${eqEnabled && !isIOSDevice() ? 'is-active' : ''}`}
                onClick={() => setEqOpen(true)}
                aria-label="Открыть эквалайзер"
                aria-haspopup="dialog"
                title="Эквалайзер и пресеты (E)"
                data-testid="np-eq-btn"
              >
                <SlidersHorizontal size={20} />
              </button>
            </div>
            {nextTrack ? (
              <button
                type="button"
                className="np-next"
                onClick={() => jumpToQueueIndex(nextIndex)}
                title={`Слушать следующим: ${nextTrack.title}`}
              >
                <Cover
                  src={nextTrack.coverUrl}
                  alt=""
                  seed={`${nextTrack.albumArtist || nextTrack.artist}|${nextTrack.album}`}
                  className="np-next-cover"
                  decorative
                  fallbackLabel={nextTrack.title}
                />
                <span className="np-next-copy">
                  <span className="np-next-label">Далее</span>
                  <span className="np-next-title">{nextTrack.title}</span>
                  <span className="np-next-artist">{nextTrack.artist}</span>
                </span>
                <SkipForward size={18} className="np-next-icon" />
              </button>
            ) : (
              <div className="np-next np-next-empty">
                <span className="np-next-label">Далее</span>
                <span className="np-next-title">
                  {repeat === 'one' ? 'Этот трек повторится' : 'Очередь закончится'}
                </span>
              </div>
            )}
          </div>

          <p className="np-footnote">
            <span className="local-dot" aria-hidden="true" />
            Играет с вашего устройства. Ничего не загружается в облако.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
