import type { CSSProperties, ReactNode } from 'react';
import { ArrowRight, Heart, ListMusic, Play, Plus } from 'lucide-react';
import type { Album, Artist, Playlist, Track } from '../types';
import { artistIdFor, getPlaylistCovers } from '../lib/collections';
import { tracksWord } from '../lib/format';
import { paletteCssVars } from '../lib/cover';
import { useAppStore } from '../store';
import { Cover } from './Cover';

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        <h2 className="section-title">{title}</h2>
        {subtitle && <p className="section-sub">{subtitle}</p>}
      </div>
      {action && <div className="section-action">{action}</div>}
    </div>
  );
}

export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="section-link" href={href}>
      {children}
      <ArrowRight size={15} />
    </a>
  );
}

export function LikedCover({ className = '' }: { className?: string }) {
  return (
    <div className={`cover liked-cover ${className}`} role="img" aria-label="Любимые треки">
      <span className="liked-cover-orb liked-cover-orb-one" />
      <span className="liked-cover-orb liked-cover-orb-two" />
      <Heart fill="currentColor" strokeWidth={1.3} />
      <span className="liked-cover-ring" />
    </div>
  );
}

export function PlaylistCover({
  playlist,
  tracks,
  className = '',
  decorative = false,
}: {
  playlist: Playlist;
  tracks: Track[];
  className?: string;
  decorative?: boolean;
}) {
  const covers = getPlaylistCovers(playlist, tracks);
  const label = `Обложка плейлиста «${playlist.name}»`;
  return (
    <div
      className={`cover playlist-cover ${className}`}
      style={paletteCssVars(playlist.name) as CSSProperties}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
    >
      {covers.length === 0 && (
        <div className="playlist-cover-empty">
          <span className="playlist-cover-orb" />
          <ListMusic aria-hidden="true" />
        </div>
      )}
      {covers.length === 1 && <img src={covers[0]} alt="" loading="lazy" draggable={false} />}
      {covers.length > 1 && (
        <div className="playlist-mosaic">
          {Array.from({ length: 4 }).map((_, index) => {
            const cover = covers[index % covers.length];
            return <img key={`${cover}-${index}`} src={cover} alt="" loading="lazy" draggable={false} />;
          })}
        </div>
      )}
    </div>
  );
}

export function AlbumCard({ album }: { album: Album }) {
  const playContext = useAppStore((state) => state.playContext);
  const artistHref = `#/artist/${artistIdFor(album.artist)}`;
  return (
    <article className="album-card">
      <div className="album-card-art">
        <a href={`#/album/${album.id}`} aria-label={`Открыть альбом «${album.title}»`} className="album-card-link">
          <Cover
            src={album.coverUrl}
            alt={`Обложка альбома «${album.title}»`}
            seed={`${album.artist}|${album.title}`}
            className="album-card-cover"
            fallbackLabel={album.title}
          />
        </a>
        <button
          type="button"
          className="card-play"
          onClick={() => playContext(album.trackIds, album.trackIds[0])}
          aria-label={`Слушать альбом «${album.title}»`}
          title="Слушать альбом"
          disabled={album.trackIds.length === 0}
        >
          <Play size={18} fill="currentColor" />
        </button>
      </div>
      <a className="card-title" href={`#/album/${album.id}`} title={album.title}>
        {album.title}
      </a>
      <a className="card-sub" href={artistHref} title={album.artist}>
        {album.artist}
        {album.year ? <span className="card-year"> · {album.year}</span> : null}
      </a>
    </article>
  );
}

export function PlaylistCard({ playlist, tracks }: { playlist: Playlist; tracks: Track[] }) {
  const playContext = useAppStore((state) => state.playContext);
  const available = new Set(tracks.map((track) => track.id));
  const validIds = playlist.trackIds.filter((id) => available.has(id));
  return (
    <article className="album-card playlist-card">
      <div className="album-card-art">
        <a
          href={`#/playlist/${playlist.id}`}
          aria-label={`Открыть плейлист «${playlist.name}»`}
          className="album-card-link"
        >
          <PlaylistCover playlist={playlist} tracks={tracks} className="album-card-cover" decorative />
        </a>
        <button
          type="button"
          className="card-play"
          onClick={() => playContext(playlist.trackIds, validIds[0])}
          aria-label={`Слушать плейлист «${playlist.name}»`}
          title="Слушать плейлист"
          disabled={validIds.length === 0}
        >
          <Play size={18} fill="currentColor" />
        </button>
      </div>
      <a className="card-title" href={`#/playlist/${playlist.id}`} title={playlist.name}>
        {playlist.name}
      </a>
      <span className="card-sub card-sub-static">
        {validIds.length === 0 ? 'Пока пусто' : tracksWord(validIds.length)}
      </span>
    </article>
  );
}

export function ArtistCard({ artist }: { artist: Artist }) {
  return (
    <article className="artist-card">
      <a href={`#/artist/${artist.id}`} className="artist-card-link" aria-label={`Открыть исполнителя ${artist.name}`}>
        <Cover
          src={artist.coverUrl}
          alt={`Фото исполнителя ${artist.name}`}
          seed={artist.name}
          className="artist-avatar"
          fallbackLabel={artist.name}
        />
        <span className="artist-card-name" title={artist.name}>
          {artist.name}
        </span>
        <span className="artist-card-meta">{tracksWord(artist.trackIds.length)}</span>
      </a>
    </article>
  );
}

export function CreateCard({ variant = 'playlist' }: { variant?: 'playlist' }) {
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);
  return (
    <button
      type="button"
      className="create-card"
      onClick={() => openPlaylistModal({ mode: 'create' })}
      aria-label="Создать новый плейлист"
    >
      <span className="create-card-art">
        <Plus size={28} />
      </span>
      <span className="create-card-title">{variant === 'playlist' ? 'Новый плейлист' : 'Создать'}</span>
      <span className="create-card-sub">Соберите свою подборку</span>
    </button>
  );
}
