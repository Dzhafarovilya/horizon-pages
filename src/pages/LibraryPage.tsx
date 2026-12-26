import { useMemo } from 'react';
import {
  ChevronDown,
  Disc3,
  FileAudio,
  FolderOpen,
  ListMusic,
  Mic2,
  Music2,
  Play,
  Plus,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import { useAppStore } from '../store';
import type { LibraryTab, TrackSort } from '../types';
import {
  albumsWord,
  artistsWord,
  formatLongDuration,
  playlistsWord,
  tracksWord,
} from '../lib/format';
import {
  buildAlbums,
  buildArtists,
  sortTracks,
} from '../lib/collections';
import { TrackList } from '../components/TrackList';
import {
  AlbumCard,
  ArtistCard,
  CreateCard,
  PlaylistCard,
} from '../components/Cards';

const TABS: Array<{ key: LibraryTab; label: string; icon: typeof Music2 }> = [
  { key: 'tracks', label: 'Треки', icon: Music2 },
  { key: 'albums', label: 'Альбомы', icon: Disc3 },
  { key: 'artists', label: 'Исполнители', icon: Mic2 },
  { key: 'playlists', label: 'Плейлисты', icon: ListMusic },
];

const SORTS: Array<{ value: TrackSort; label: string }> = [
  { value: 'added', label: 'Недавно добавленные' },
  { value: 'title', label: 'По названию' },
  { value: 'artist', label: 'По исполнителю' },
  { value: 'album', label: 'По альбому' },
  { value: 'duration', label: 'По длительности' },
];

export function LibraryPage({ tab }: { tab: LibraryTab }) {
  const tracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const librarySort = useAppStore((state) => state.librarySort);
  const setLibrarySort = useAppStore((state) => state.setLibrarySort);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);
  const triggerFilesPicker = useAppStore((state) => state.triggerFilesPicker);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks, albums), [tracks, albums]);
  const sortedTracks = useMemo(() => sortTracks(tracks, librarySort), [tracks, librarySort]);
  const addedTracks = useMemo(() => sortTracks(tracks, 'added'), [tracks]);
  const sortedIds = useMemo(() => sortedTracks.map((track) => track.id), [sortedTracks]);
  const addedIds = useMemo(() => addedTracks.map((track) => track.id), [addedTracks]);
  const totalDuration = useMemo(() => tracks.reduce((total, track) => total + track.duration, 0), [tracks]);

  const counts: Record<LibraryTab, number> = {
    tracks: tracks.length,
    albums: albums.length,
    artists: artists.length,
    playlists: playlists.length,
  };

  const hasTracks = tracks.length > 0;

  return (
    <div className="page library-page">
      <div className="page-heading library-heading">
        <div>
          <p className="eyebrow">Всё в одном месте</p>
          <h1 className="page-title">Моя медиатека</h1>
          <p className="page-lead">
            {hasTracks ? (
              <>
                {tracksWord(tracks.length)} · {albumsWord(albums.length)} · {artistsWord(artists.length)} ·{' '}
                {formatLongDuration(totalDuration)} звучания
              </>
            ) : (
              'Здесь появятся ваши треки, альбомы, исполнители и плейлисты.'
            )}
          </p>
        </div>
        {hasTracks && (
          <div className="heading-actions">
            <button type="button" className="btn btn-accent" onClick={() => playContext(addedIds, addedIds[0])}>
              <Play size={17} fill="currentColor" />
              Слушать всё
            </button>
            <button type="button" className="btn btn-outline" onClick={() => shufflePlay(addedIds)}>
              <Shuffle size={17} />
              Перемешать
            </button>
          </div>
        )}
      </div>

      <nav className="library-tabs" role="tablist" aria-label="Разделы медиатеки">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <a
              key={item.key}
              href={`#/library/${item.key}`}
              role="tab"
              aria-selected={active}
              className={`library-tab ${active ? 'is-active' : ''}`}
            >
              <Icon size={17} />
              {item.label}
              <span className="library-tab-count">{counts[item.key]}</span>
            </a>
          );
        })}
      </nav>

      {!hasTracks ? (
        <div className="library-empty">
          <div className="library-empty-art" aria-hidden="true">
            <span className="library-empty-disc">
              <Disc3 size={38} strokeWidth={1.4} />
            </span>
            <span className="library-empty-ring" />
          </div>
          <h2 className="library-empty-title">Медиатека пока пуста</h2>
          <p className="library-empty-text">
            Выберите папку с музыкой — Horizon сама найдёт треки, прочитает теги и обложки, разложит всё по
            альбомам и исполнителям. Тихо, темно и только ваша музыка.
          </p>
          <div className="library-empty-actions">
            <button type="button" className="btn btn-accent btn-large" onClick={() => setAddMusicOpen(true)}>
              <FolderOpen size={18} />
              Выбрать папку с музыкой
            </button>
            <button
              type="button"
              className="btn btn-outline btn-large"
              onClick={triggerFilesPicker}
            >
              <FileAudio size={17} />
              Отдельные файлы
            </button>
          </div>
          <p className="library-empty-hint">
            FLAC · WAV · AIFF · AAC · MP3 · OGG · OPUS — lossless без перекодирования
          </p>
        </div>
      ) : tab === 'tracks' ? (
        <>
          <div className="library-toolbar">
            <span className="library-toolbar-info">
              {tracksWord(sortedTracks.length)} · {formatLongDuration(totalDuration)}
            </span>
            <label className="sort-control">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="sort-label">Сортировка</span>
              <span className="sort-select-wrap">
                <select
                  className="sort-select"
                  value={librarySort}
                  onChange={(event) => setLibrarySort(event.target.value as TrackSort)}
                  aria-label="Сортировка треков"
                >
                  {SORTS.map((sort) => (
                    <option key={sort.value} value={sort.value}>
                      {sort.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} className="sort-chevron" aria-hidden="true" />
              </span>
            </label>
          </div>
          <TrackList tracks={sortedTracks} contextIds={sortedIds} />
          <p className="library-tip">
            Совет: правый клик по треку открывает быстрые действия — очередь, плейлисты и любимые.
          </p>
        </>
      ) : tab === 'albums' ? (
        <>
          <div className="library-toolbar">
            <span className="library-toolbar-info">{albumsWord(albums.length)}</span>
          </div>
          <div className="cards-grid albums-grid">
            {albums.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </>
      ) : tab === 'artists' ? (
        <>
          <div className="library-toolbar">
            <span className="library-toolbar-info">{artistsWord(artists.length)}</span>
          </div>
          <div className="artists-grid">
            {artists.map((artist) => (
              <ArtistCard key={artist.id} artist={artist} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="library-toolbar">
            <span className="library-toolbar-info">{playlistsWord(playlists.length)}</span>
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => openPlaylistModal({ mode: 'create' })}
            >
              <Plus size={16} />
              Новый плейлист
            </button>
          </div>
          {playlists.length === 0 ? (
            <div className="playlists-empty playlists-empty-library">
              <span className="playlists-empty-icon">
                <ListMusic size={23} />
              </span>
              <div className="playlists-empty-copy">
                <h3>Плейлистов пока нет</h3>
                <p>Создайте подборку для дороги, работы или тихого вечера — и наполняйте её любимыми треками.</p>
              </div>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => openPlaylistModal({ mode: 'create' })}
              >
                <Plus size={17} />
                Создать плейлист
              </button>
            </div>
          ) : (
            <div className="cards-grid">
              <CreateCard />
              {playlists.map((playlist) => (
                <PlaylistCard key={playlist.id} playlist={playlist} tracks={tracks} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
