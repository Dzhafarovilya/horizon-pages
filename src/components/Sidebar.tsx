import { useMemo, type CSSProperties } from 'react';
import { BellRing, Heart, House, LibraryBig, ListMusic, Plus, Search, X } from 'lucide-react';
import { useAppStore } from '../store';
import { useRoute } from '../lib/router';
import { getLikedTracks, getPlaylistCovers } from '../lib/collections';
import { paletteCssVars } from '../lib/cover';
import { tracksWord } from '../lib/format';
import { Brand } from './Logo';
import { LikedCover } from './Cards';

export function Sidebar() {
  const route = useRoute();
  const tracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const likedIds = useAppStore((state) => state.likedIds);
  const sidebarOpen = useAppStore((state) => state.sidebarOpen);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);

  const likedTracks = useMemo(() => getLikedTracks(tracks, likedIds), [tracks, likedIds]);
  const close = () => setSidebarOpen(false);

  const isHome = route.name === 'home';
  const isSearch = route.name === 'search';
  const isReleases = route.name === 'releases';
  const isLibrary = route.name === 'library';
  const isLiked = route.name === 'liked';

  return (
    <>
      {sidebarOpen && <button type="button" className="sidebar-scrim" aria-label="Закрыть меню" onClick={close} />}
      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Боковая панель">
        <div className="sidebar-top">
          <a className="brand" href="#/" onClick={close} aria-label="Horizon — на главную">
            <Brand />
          </a>
          <button type="button" className="icon-btn sidebar-close" onClick={close} aria-label="Закрыть меню">
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Навигация">
          <a
            className={`nav-item ${isHome ? 'is-active' : ''}`}
            href="#/"
            onClick={close}
            aria-current={isHome ? 'page' : undefined}
          >
            <span className="nav-icon">
              <House size={19} strokeWidth={1.9} />
            </span>
            Главная
          </a>
          <a
            className={`nav-item ${isSearch ? 'is-active' : ''}`}
            href="#/search"
            onClick={close}
            aria-current={isSearch ? 'page' : undefined}
          >
            <span className="nav-icon">
              <Search size={19} strokeWidth={1.9} />
            </span>
            Поиск
          </a>
          <a
            className={`nav-item ${isLibrary ? 'is-active' : ''}`}
            href="#/library/tracks"
            onClick={close}
            aria-current={isLibrary ? 'page' : undefined}
          >
            <span className="nav-icon">
              <LibraryBig size={19} strokeWidth={1.9} />
            </span>
            Моя медиатека
          </a>
          <a
            className={`nav-item ${isReleases ? 'is-active' : ''}`}
            href="#/releases"
            onClick={close}
            aria-current={isReleases ? 'page' : undefined}
          >
            <span className="nav-icon">
              <BellRing size={19} strokeWidth={1.9} />
            </span>
            Релизы
          </a>
        </nav>

        <div className="sidebar-divider" />

        <div className="sidebar-library">
          <a
            className={`sidebar-liked ${isLiked ? 'is-active' : ''}`}
            href="#/liked"
            onClick={close}
            aria-current={isLiked ? 'page' : undefined}
          >
            <LikedCover className="sidebar-liked-cover" />
            <span className="sidebar-liked-text">
              <span className="sidebar-liked-title">Любимые треки</span>
              <span className="sidebar-liked-meta">
                {likedTracks.length > 0 ? tracksWord(likedTracks.length) : 'Отмечайте сердечком'}
              </span>
            </span>
            <Heart size={15} className="sidebar-liked-icon" aria-hidden="true" />
          </a>
        </div>

        <div className="sidebar-playlists-head">
          <span className="sidebar-label">Плейлисты</span>
          <button
            type="button"
            className="sidebar-add-playlist"
            onClick={() => {
              openPlaylistModal({ mode: 'create' });
              close();
            }}
            aria-label="Создать плейлист"
            title="Создать плейлист"
          >
            <Plus size={17} />
          </button>
        </div>

        <div className="sidebar-playlists">
          {playlists.length === 0 ? (
            <button
              type="button"
              className="sidebar-empty-playlist"
              onClick={() => {
                openPlaylistModal({ mode: 'create' });
                close();
              }}
            >
              <span className="sidebar-empty-plus">
                <Plus size={14} />
              </span>
              Создайте первый плейлист
            </button>
          ) : (
            playlists.map((playlist) => {
              const cover = getPlaylistCovers(playlist, tracks)[0];
              const active = route.name === 'playlist' && route.id === playlist.id;
              return (
                <a
                  key={playlist.id}
                  href={`#/playlist/${playlist.id}`}
                  className={`sidebar-playlist ${active ? 'is-active' : ''}`}
                  onClick={close}
                  aria-current={active ? 'page' : undefined}
                  title={playlist.name}
                >
                  <span
                    className="sidebar-thumb"
                    style={paletteCssVars(playlist.name) as CSSProperties}
                    aria-hidden="true"
                  >
                    {cover ? <img src={cover} alt="" loading="lazy" draggable={false} /> : <ListMusic size={14} />}
                  </span>
                  <span className="sidebar-playlist-name">{playlist.name}</span>
                </a>
              );
            })
          )}
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="sidebar-import-btn sidebar-import-btn-solo"
            onClick={() => {
              setAddMusicOpen(true);
              close();
            }}
          >
            <Plus size={17} />
            Добавить музыку
          </button>
        </div>
      </aside>
    </>
  );
}
