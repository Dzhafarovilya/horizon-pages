import { useMemo } from 'react';
import { FolderOpen, Plus, Search, X } from 'lucide-react';
import { useAppStore } from '../store';
import {
  buildAlbums,
  buildArtists,
  collectGenres,
  searchLibrary,
} from '../lib/collections';
import { ruPlural, tracksWord } from '../lib/format';
import { TrackList } from '../components/TrackList';
import {
  AlbumCard,
  ArtistCard,
  PlaylistCard,
  SectionHeader,
} from '../components/Cards';

export function SearchPage() {
  const searchQuery = useAppStore((state) => state.searchQuery);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const tracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks, albums), [tracks, albums]);
  const genres = useMemo(() => collectGenres(tracks), [tracks]);
  const query = searchQuery.trim();
  const results = useMemo(
    () => searchLibrary({ tracks, albums, artists, playlists }, searchQuery),
    [tracks, albums, artists, playlists, searchQuery],
  );

  const hasResults =
    results.tracks.length > 0 ||
    results.albums.length > 0 ||
    results.artists.length > 0 ||
    results.playlists.length > 0;
  const totalResults =
    results.tracks.length + results.albums.length + results.artists.length + results.playlists.length;

  const mobileSearchField = (
    <div className="search-page-field">
      <Search size={19} className="search-page-icon" aria-hidden="true" />
      <input
        type="search"
        className="search-page-input"
        placeholder="Трек, исполнитель, альбом…"
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
        aria-label="Поиск по медиатеке"
        autoComplete="off"
        spellCheck={false}
      />
      {searchQuery && (
        <button
          type="button"
          className="search-page-clear"
          onClick={() => setSearchQuery('')}
          aria-label="Очистить поиск"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );

  return (
    <div className="page search-page">
      <div className="page-heading search-heading">
        <div>
          <p className="eyebrow">Ваша медиатека</p>
          <h1 className="page-title">Поиск</h1>
        </div>
        {mobileSearchField}
      </div>

      {!query ? (
        <div className="search-idle">
          <div className="search-idle-art" aria-hidden="true">
            <span className="search-ring search-ring-one" />
            <span className="search-ring search-ring-two" />
            <span className="search-idle-icon">
              <Search size={34} strokeWidth={1.6} />
            </span>
          </div>
          <h2 className="search-idle-title">Что хотите услышать?</h2>
          <p className="search-idle-text">
            Начните вводить название трека, имя исполнителя или альбом. Horizon ищет только по вашей локальной
            медиатеке — быстро и без интернета.
          </p>
          {tracks.length === 0 ? (
            <button type="button" className="btn btn-accent" onClick={() => setAddMusicOpen(true)}>
              <FolderOpen size={17} />
              Добавить музыку
            </button>
          ) : genres.length > 0 ? (
            <div className="genre-block">
              <span className="genre-label">Можно начать с жанра</span>
              <div className="genre-chips">
                {genres.map((genre) => (
                  <button
                    type="button"
                    key={genre}
                    className="genre-chip"
                    onClick={() => setSearchQuery(genre)}
                  >
                    {genre}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="genre-chips">
              {['Неон', 'Утро', 'Дождь', 'Ночь'].map((hint) => (
                <button
                  type="button"
                  key={hint}
                  className="genre-chip"
                  onClick={() => setSearchQuery(hint)}
                >
                  {hint}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : !hasResults ? (
        <div className="search-idle search-no-results">
          <div className="search-idle-art search-idle-art-small" aria-hidden="true">
            <span className="search-ring search-ring-one" />
            <span className="search-idle-icon">
              <Search size={28} strokeWidth={1.6} />
            </span>
          </div>
          <h2 className="search-idle-title">Ничего не нашлось</h2>
          <p className="search-idle-text">
            По запросу «{query}» в медиатеке ничего нет. Попробуйте другое название, имя исполнителя или альбом.
          </p>
          <div className="search-empty-actions">
            <button type="button" className="btn btn-outline" onClick={() => setSearchQuery('')}>
              <X size={16} />
              Очистить поиск
            </button>
            {tracks.length === 0 && (
              <button type="button" className="btn btn-accent" onClick={() => setAddMusicOpen(true)}>
                <Plus size={17} />
                Добавить музыку
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="search-results">
          <p className="search-summary">
            Найдено по запросу <strong>«{query}»</strong>
            <span className="search-summary-count">
              {totalResults} {ruPlural(totalResults, 'результат', 'результата', 'результатов')}
            </span>
          </p>

          {results.tracks.length > 0 && (
            <section className="search-section">
              <SectionHeader title="Треки" subtitle={tracksWord(results.tracks.length)} />
              <TrackList tracks={results.tracks} contextIds={results.tracks.map((track) => track.id)} />
            </section>
          )}

          {results.albums.length > 0 && (
            <section className="search-section">
              <SectionHeader title="Альбомы" />
              <div className="cards-grid albums-grid">
                {results.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          {results.artists.length > 0 && (
            <section className="search-section">
              <SectionHeader title="Исполнители" />
              <div className="artists-grid">
                {results.artists.map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
            </section>
          )}

          {results.playlists.length > 0 && (
            <section className="search-section">
              <SectionHeader title="Плейлисты" />
              <div className="cards-grid">
                {results.playlists.map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} tracks={tracks} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
