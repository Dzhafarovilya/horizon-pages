import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Heart, ImagePlus, ListEnd, ListMusic, ListPlus, Play, Trash2 } from 'lucide-react';
import { useAppStore } from '../store';
import { Cover } from './Cover';

export function ContextMenu() {
  const menu = useAppStore((state) => state.contextMenu);
  const tracks = useAppStore((state) => state.tracks);
  const likedIds = useAppStore((state) => state.likedIds);
  const closeContextMenu = useAppStore((state) => state.closeContextMenu);
  const playContext = useAppStore((state) => state.playContext);
  const togglePlay = useAppStore((state) => state.togglePlay);
  const toggleLike = useAppStore((state) => state.toggleLike);
  const addToQueue = useAppStore((state) => state.addToQueue);
  const playNext = useAppStore((state) => state.playNext);
  const openPlaylistPicker = useAppStore((state) => state.openPlaylistPicker);
  const openCoverEditor = useAppStore((state) => state.openCoverEditor);
  const removeFromPlaylist = useAppStore((state) => state.removeFromPlaylist);
  const removeSessionTrack = useAppStore((state) => state.removeSessionTrack);

  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) {
      setPosition(null);
      return;
    }
    const rect = menuRef.current.getBoundingClientRect();
    const margin = 8;
    let left = menu.x;
    let top = menu.y;
    if (left + rect.width > window.innerWidth - margin) {
      left = menu.x - rect.width;
    }
    if (top + rect.height > window.innerHeight - margin) {
      top = menu.y - rect.height - 8;
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - rect.width - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - rect.height - margin));
    setPosition({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(event.target as Node)) return;
      closeContextMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeContextMenu();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', closeContextMenu);
    window.addEventListener('scroll', closeContextMenu, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', closeContextMenu);
      window.removeEventListener('scroll', closeContextMenu, true);
    };
  }, [menu, closeContextMenu]);

  if (!menu) return null;
  const track = tracks.find((item) => item.id === menu.trackId);
  if (!track) return null;
  const liked = likedIds.includes(track.id);

  const run = (action: () => void) => {
    closeContextMenu();
    action();
  };

  const style: CSSProperties = position
    ? { left: position.left, top: position.top }
    : { left: menu.x, top: menu.y, visibility: 'hidden' };

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={`Действия с треком «${track.title}»`}
      style={style}
      data-testid="context-menu"
    >
      <div className="context-track">
        <Cover
          src={track.coverUrl}
          alt=""
          seed={`${track.albumArtist || track.artist}|${track.album}`}
          className="context-cover"
          decorative
          fallbackLabel={track.title}
        />
        <div className="context-track-copy">
          <span className="context-track-title" title={track.title}>
            {track.title}
          </span>
          <span className="context-track-artist" title={track.artist}>
            {track.artist}
          </span>
        </div>
      </div>
      <div className="context-separator" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="context-item"
        onClick={() =>
          run(() => {
            const state = useAppStore.getState();
            if (state.currentTrackId === track.id) {
              if (!state.isPlaying) togglePlay();
            } else {
              playContext(menu.contextIds.length ? menu.contextIds : [track.id], track.id);
            }
          })
        }
      >
        <Play size={17} />
        Слушать
      </button>
      <button type="button" role="menuitem" className="context-item" onClick={() => run(() => playNext(track.id))}>
        <ListEnd size={17} />
        Играть следующим
      </button>
      <button type="button" role="menuitem" className="context-item" onClick={() => run(() => addToQueue(track.id))}>
        <ListPlus size={17} />
        Добавить в очередь
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-item"
        onClick={() => run(() => openPlaylistPicker(track.id))}
      >
        <ListMusic size={17} />
        Добавить в плейлист…
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-item"
        onClick={() => run(() => openCoverEditor(track.id))}
      >
        <ImagePlus size={17} />
        {track.customCover ? 'Изменить обложку…' : track.coverUrl ? 'Заменить обложку…' : 'Добавить обложку…'}
      </button>
      <div className="context-separator" role="separator" />
      <button type="button" role="menuitem" className="context-item" onClick={() => run(() => toggleLike(track.id))}>
        <Heart size={17} fill={liked ? 'currentColor' : 'none'} className={liked ? 'context-heart-active' : ''} />
        {liked ? 'Убрать из любимых' : 'В любимые треки'}
      </button>
      {menu.playlistId && (
        <>
          <div className="context-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="context-item context-item-danger"
            onClick={() => run(() => removeFromPlaylist(menu.playlistId!, track.id))}
          >
            <Trash2 size={17} />
            Убрать из плейлиста
          </button>
        </>
      )}
      {track.sourceId === 'session' && (
        <>
          <div className="context-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="context-item context-item-danger"
            onClick={() => run(() => removeSessionTrack(track.id))}
          >
            <Trash2 size={17} />
            Убрать из медиатеки
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
