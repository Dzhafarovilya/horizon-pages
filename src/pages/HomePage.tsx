import { useMemo, type ReactNode } from 'react';
import {
  AudioLines,
  FileAudio,
  FolderOpen,
  HardDrive,
  Heart,
  ListMusic,
  Play,
  Plus,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../store';
import { isBrowserLibrarySupported } from '../lib/browser-library';
import { buildAlbums, buildArtists, getLikedTracks, sortTracks } from '../lib/collections';
import { formatLongDuration, formatTodayEyebrow, getGreeting, resolveAsset, ruPlural, tracksWord } from '../lib/format';
import { Cover } from '../components/Cover';
import { IosInstallNotice } from '../components/IosInstallNotice';
import {
  AlbumCard,
  ArtistCard,
  CreateCard,
  LikedCover,
  PlaylistCard,
  PlaylistCover,
  SectionHeader,
  SectionLink,
} from '../components/Cards';

const ONBOARDING_ART = [
  { src: 'artwork/cover-01.jpg?v=horizon-h', seed: 'Horizon|After Midnight', title: 'After Midnight' },
  { src: 'artwork/cover-02.jpg?v=horizon-h', seed: 'Horizon|Velvet Static', title: 'Velvet Static' },
  { src: 'artwork/cover-03.jpg?v=horizon-h', seed: 'Horizon|Ashes & Wine', title: 'Ashes & Wine' },
  { src: 'artwork/cover-04.jpg?v=horizon-h', seed: 'Horizon|Low Light', title: 'Low Light' },
];

export function HomePage() {
  const tracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const likedIds = useAppStore((state) => state.likedIds);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const triggerFilesPicker = useAppStore((state) => state.triggerFilesPicker);
  const triggerBrowserFilesPicker = useAppStore((state) => state.triggerBrowserFilesPicker);
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks, albums), [tracks, albums]);
  const likedTracks = useMemo(() => getLikedTracks(tracks, likedIds), [tracks, likedIds]);
  const addedOrder = useMemo(() => sortTracks(tracks, 'added'), [tracks]);
  const allIds = useMemo(() => addedOrder.map((track) => track.id), [addedOrder]);
  const totalDuration = useMemo(() => tracks.reduce((total, track) => total + track.duration, 0), [tracks]);
  const fsSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
  const browserStoreSupported = isBrowserLibrarySupported();
  // On phones (no persistent folder handles) make the durable browser copy the
  // main call to action instead of the session-only file picker.
  const browserSavePrimary = !fsSupported && browserStoreSupported;

  if (tracks.length === 0) {
    return (
      <div className="page onboarding-page">
        <section className="onboarding">
          <div className="onboarding-copy">
            <p className="eyebrow onboarding-eyebrow">
              <span className="pulse-dot" aria-hidden="true" />
              Локальный плеер · без облака
            </p>
            <div className="onboarding-actions">
              <button
                type="button"
                className="btn btn-accent btn-large"
                onClick={browserSavePrimary ? triggerBrowserFilesPicker : () => setAddMusicOpen(true)}
                data-testid="onboarding-add"
              >
                {browserSavePrimary ? <HardDrive size={19} /> : <FolderOpen size={19} />}
                {browserSavePrimary ? 'Сохранить музыку в браузер' : 'Выбрать папку с музыкой'}
              </button>
              {fsSupported && browserStoreSupported && (
                <button
                  type="button"
                  className="btn btn-outline btn-large"
                  onClick={triggerBrowserFilesPicker}
                  data-testid="onboarding-save"
                >
                  <HardDrive size={18} />
                  Сохранить в браузер
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline btn-large"
                onClick={triggerFilesPicker}
                data-testid="onboarding-files"
              >
                <FileAudio size={18} />
                {browserSavePrimary ? 'Отдельные файлы (временно)' : 'Выбрать отдельные файлы (временно)'}
              </button>
            </div>
            <IosInstallNotice compact />
            <div className="onboarding-secondary">
              <span className="onboarding-drop-hint">
                <Upload size={15} aria-hidden="true" />
                Или перетащите папку или файлы в окно
              </span>
              <span className="onboarding-sep" aria-hidden="true" />
              <span className="onboarding-formats">FLAC · WAV · AIFF · AAC · MP3 · OGG · OPUS</span>
            </div>
            <ul className="onboarding-features">
              <li>
                <span className="onboarding-feature-icon">
                  <HardDrive size={18} />
                </span>
                <span>
                  <strong>Только локально</strong>
                  <small>Файлы не покидают устройство</small>
                </span>
              </li>
              <li>
                <span className="onboarding-feature-icon">
                  <AudioLines size={18} />
                </span>
                <span>
                  <strong>Lossless и Hi-Res</strong>
                  <small>FLAC, WAV, AIFF — без потерь</small>
                </span>
              </li>
              <li>
                <span className="onboarding-feature-icon">
                  <SlidersHorizontal size={18} />
                </span>
                <span>
                  <strong>Эквалайзер и пресеты</strong>
                  <small>10 полос, 19 настроек, авто по жанру</small>
                </span>
              </li>
              <li>
                <span className="onboarding-feature-icon">
                  <Heart size={18} />
                </span>
                <span>
                  <strong>Плейлисты и любимые</strong>
                  <small>Всё сохраняется между сессиями</small>
                </span>
              </li>
            </ul>
          </div>

          <div className="onboarding-art" aria-hidden="true">
            <div className="onboarding-orbit onboarding-orbit-one" />
            <div className="onboarding-orbit onboarding-orbit-two" />
            <div className="onboarding-vinyl">
              <span className="onboarding-vinyl-groove" />
              <span className="onboarding-vinyl-label" />
            </div>
            {ONBOARDING_ART.map((item, index) => (
              <div className={`onboarding-fan-card fan-${index + 1}`} key={item.title}>
                <Cover
                  src={resolveAsset(item.src)}
                  alt=""
                  seed={item.seed}
                  className="onboarding-fan-cover"
                  decorative
                  eager={index < 2}
                  fallbackLabel={item.title}
                />
                <span className="onboarding-fan-shine" />
              </div>
            ))}
            <div className="onboarding-chip">
              <span className="onboarding-chip-icon">
                <SlidersHorizontal size={21} />
              </span>
              <span className="onboarding-chip-copy">
                <span className="onboarding-chip-label">Эквалайзер Horizon</span>
                <span className="onboarding-chip-title">Лучший пресет под твой жанр</span>
                <span className="onboarding-chip-sub">19 настроек · 10 полос · Auto</span>
              </span>
            </div>
            <div className="onboarding-art-note">
              <Sparkles size={14} />
              Horizon · после полуночи
            </div>
          </div>
        </section>
      </div>
    );
  }

  const trackMap = new Map(tracks.map((track) => [track.id, track]));
  const quickItems: Array<{
    key: string;
    title: string;
    sub: string;
    art: ReactNode;
    onPlay: () => void;
  }> = [];

  if (likedTracks.length > 0) {
    const ids = likedTracks.map((track) => track.id);
    quickItems.push({
      key: 'liked',
      title: 'Любимые треки',
      sub: tracksWord(ids.length),
      art: <LikedCover className="quick-cover" />,
      onPlay: () => playContext(ids, ids[0]),
    });
  }
  for (const playlist of playlists.slice(0, 3)) {
    const ids = playlist.trackIds.filter((id) => trackMap.has(id));
    if (ids.length === 0) continue;
    quickItems.push({
      key: `playlist-${playlist.id}`,
      title: playlist.name,
      sub: tracksWord(ids.length),
      art: <PlaylistCover playlist={playlist} tracks={tracks} className="quick-cover" decorative />,
      onPlay: () => playContext(ids, ids[0]),
    });
  }
  for (const album of albums) {
    if (quickItems.length >= 6) break;
    quickItems.push({
      key: `album-${album.id}`,
      title: album.title,
      sub: album.artist,
      art: <Cover src={album.coverUrl} alt="" seed={`${album.artist}|${album.title}`} className="quick-cover" decorative />,
      onPlay: () => playContext(album.trackIds, album.trackIds[0]),
    });
  }
  const quick = quickItems.slice(0, 6);
  const homeArtists = [...artists]
    .sort((a, b) => b.trackIds.length - a.trackIds.length || a.name.localeCompare(b.name, 'ru'))
    .slice(0, 6);
  const recentAlbums = albums.slice(0, 6);
  const homePlaylists = playlists.slice(0, 5);
  const heroCovers = recentAlbums.slice(0, 3);

  return (
    <div className="page home-page">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="eyebrow">{formatTodayEyebrow()}</p>
          <h1 className="home-greeting">
            {getGreeting()}
            <span className="accent-dot">.</span>
          </h1>
          <div className="home-actions">
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => playContext(allIds, allIds[0])}
              disabled={allIds.length === 0}
            >
              <Play size={17} fill="currentColor" />
              Слушать всё
            </button>
            <button type="button" className="btn btn-outline" onClick={() => shufflePlay(allIds)} disabled={allIds.length === 0}>
              <Shuffle size={17} />
              Перемешать
            </button>
          </div>
          <div className="home-stats">
            <div className="home-stat">
              <strong>{tracks.length}</strong>
              <span>{ruPlural(tracks.length, 'трек', 'трека', 'треков')}</span>
            </div>
            <div className="home-stat">
              <strong>{albums.length}</strong>
              <span>{ruPlural(albums.length, 'альбом', 'альбома', 'альбомов')}</span>
            </div>
            <div className="home-stat">
              <strong>{artists.length}</strong>
              <span>{ruPlural(artists.length, 'исполнитель', 'исполнителя', 'исполнителей')}</span>
            </div>
            <div className="home-stat">
              <strong>{formatLongDuration(totalDuration)}</strong>
              <span>звучания</span>
            </div>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <div className="home-art-halo" />
          <div className="home-art-vinyl">
            <span />
          </div>
          {heroCovers.length > 0 ? (
            heroCovers.map((album, index) => (
              <div className={`home-art-card home-art-card-${index + 1}`} key={album.id}>
                <Cover
                  src={album.coverUrl}
                  alt=""
                  seed={`${album.artist}|${album.title}`}
                  className="home-art-cover"
                  decorative
                  eager={index === 0}
                  fallbackLabel={album.title}
                />
              </div>
            ))
          ) : (
            <div className="home-art-card home-art-card-1">
              <Cover src={undefined} alt="" seed="horizon" className="home-art-cover" decorative />
            </div>
          )}
          <div className="home-art-tag">
            <span className="local-dot" />
            Играет с этого устройства
          </div>
        </div>
      </section>

      {quick.length > 0 && (
        <section className="home-section home-quick-section" aria-label="Быстрый доступ">
          <div className="quick-grid">
            {quick.map((item) => (
              <button
                type="button"
                className="quick-tile"
                key={item.key}
                onClick={item.onPlay}
                aria-label={`Слушать: ${item.title}`}
                title={`Слушать: ${item.title}`}
              >
                <span className="quick-art">{item.art}</span>
                <span className="quick-copy">
                  <span className="quick-title">{item.title}</span>
                  <span className="quick-sub">{item.sub}</span>
                </span>
                <span className="quick-play" aria-hidden="true">
                  <Play size={16} fill="currentColor" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="home-section">
        <SectionHeader
          title="Недавно добавленные"
          subtitle="Свежие альбомы из вашей папки"
          action={<SectionLink href="#/library/albums">Все альбомы</SectionLink>}
        />
        <div className="cards-grid albums-grid">
          {recentAlbums.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      </section>

      <section className="home-section">
        <SectionHeader
          title="Твои плейлисты"
          subtitle="Подборки для любого настроения"
          action={
            playlists.length > 0 ? <SectionLink href="#/library/playlists">Все плейлисты</SectionLink> : undefined
          }
        />
        {playlists.length === 0 ? (
          <div className="playlists-empty">
            <span className="playlists-empty-icon">
              <ListMusic size={23} />
            </span>
            <div className="playlists-empty-copy">
              <h3>Соберите первую подборку</h3>
              <p>Плейлист — это настроение. Добавляйте треки из медиатеки через меню ⋯ у трека.</p>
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
            {homePlaylists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} tracks={tracks} />
            ))}
            <CreateCard />
          </div>
        )}
      </section>

      {homeArtists.length > 0 && (
        <section className="home-section">
          <SectionHeader
            title="Исполнители"
            subtitle="Все, кто звучит в вашей медиатеке"
            action={<SectionLink href="#/library/artists">Все исполнители</SectionLink>}
          />
          <div className="artists-grid">
            {homeArtists.map((artist) => (
              <ArtistCard key={artist.id} artist={artist} />
            ))}
          </div>
        </section>
      )}

      <footer className="home-footnote">
        <span className="home-footnote-mark" aria-hidden="true">
          <Sparkles size={14} />
        </span>
        <span>Horizon — локальный плеер. Файлы, любимые треки и плейлисты живут на этом устройстве.</span>
      </footer>
    </div>
  );
}
