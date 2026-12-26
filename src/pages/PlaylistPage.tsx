import { useEffect, useMemo, useRef, useState } from 'react';
import { ListMusic, MoreHorizontal, Music2, Pencil, Play, Shuffle, Trash2 } from 'lucide-react';
import { useAppStore } from '../store';
import { getPlaylistCovers, getPlaylistTracks } from '../lib/collections';
import { formatLongDuration, tracksWord } from '../lib/format';
import { CollectionHero } from '../components/CollectionHero';
import { PlaylistCover } from '../components/Cards';
import { TrackList } from '../components/TrackList';
import { NotFoundPage } from './NotFoundPage';

export function PlaylistPage({ id }: { id: string }) {
  const allTracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);
  const requestDeletePlaylist = useAppStore((state) => state.requestDeletePlaylist);

  const playlist = playlists.find((item) => item.id === id);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [id]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen]);

  const tracks = useMemo(
    () => (playlist ? getPlaylistTracks(playlist, allTracks) : []),
    [playlist, allTracks],
  );
  const ids = useMemo(() => tracks.map((track) => track.id), [tracks]);
  const totalDuration = useMemo(() => tracks.reduce((total, track) => total + track.duration, 0), [tracks]);

  if (!playlist) return <NotFoundPage title="Плейлист не найден" />;

  const covers = getPlaylistCovers(playlist, allTracks);
  const backdropUrl = covers[0];

  return (
    <div className="page collection-page playlist-page">
      <CollectionHero
        kind="playlist"
        eyebrow="Плейлист"
        title={playlist.name}
        description={playlist.description || 'Ваша личная подборка — только ваши треки и ваше настроение.'}
        meta={
          <>
            <span>Вы</span>
            {tracks.length > 0 && (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>{tracksWord(tracks.length)}</span>
                <span className="meta-dot" aria-hidden="true" />
                <span>{formatLongDuration(totalDuration)}</span>
              </>
            )}
          </>
        }
        seed={playlist.name}
        backdropUrl={backdropUrl}
        art={<PlaylistCover playlist={playlist} tracks={allTracks} className="hero-cover" decorative />}
        actions={
          <>
            <button
              type="button"
              className="btn btn-accent btn-large"
              onClick={() => playContext(ids, ids[0])}
              disabled={ids.length === 0}
            >
              <Play size={19} fill="currentColor" />
              Слушать
            </button>
            <button
              type="button"
              className="btn btn-hero-ghost btn-large"
              onClick={() => shufflePlay(ids)}
              disabled={ids.length === 0}
            >
              <Shuffle size={18} />
              Перемешать
            </button>
            <div className="hero-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="hero-more"
                onClick={() => setMenuOpen((value) => !value)}
                aria-label="Действия с плейлистом"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="Действия с плейлистом"
              >
                <MoreHorizontal size={22} />
              </button>
              {menuOpen && (
                <div className="hero-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="hero-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      openPlaylistModal({ mode: 'edit', playlistId: playlist.id });
                    }}
                  >
                    <Pencil size={16} />
                    Редактировать
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="hero-menu-item is-danger"
                    onClick={() => {
                      setMenuOpen(false);
                      requestDeletePlaylist(playlist.id);
                    }}
                  >
                    <Trash2 size={16} />
                    Удалить плейлист
                  </button>
                </div>
              )}
            </div>
          </>
        }
      />

      {tracks.length === 0 ? (
        <div className="playlist-empty">
          <div className="playlist-empty-art" aria-hidden="true">
            <span className="playlist-empty-glow" />
            <ListMusic size={36} strokeWidth={1.4} />
          </div>
          <h2>В плейлисте пока пусто</h2>
          <p>
            Откройте медиатеку, нажмите <span className="inline-more">⋯</span> у любого трека и выберите «Добавить в
            плейлист…». Или добавьте треки прямо сейчас — они появятся здесь.
          </p>
          <div className="playlist-empty-actions">
            <a href="#/library/tracks" className="btn btn-accent">
              <Music2 size={17} />
              Перейти к трекам
            </a>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => openPlaylistModal({ mode: 'edit', playlistId: playlist.id })}
            >
              <Pencil size={16} />
              Добавить описание
            </button>
          </div>
        </div>
      ) : (
        <>
          <TrackList
            tracks={tracks}
            contextIds={ids}
            playlistId={playlist.id}
            showAlbum
            showCover
          />
          <p className="library-tip">
            Нажмите <span className="inline-more">⋯</span> у трека, чтобы убрать его из плейлиста или добавить в другой.
          </p>
        </>
      )}
    </div>
  );
}
