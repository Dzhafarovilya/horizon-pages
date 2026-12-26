import { useMemo } from 'react';
import { Play, Shuffle } from 'lucide-react';
import { useAppStore } from '../store';
import { artistIdFor, buildAlbums, tracksByIds } from '../lib/collections';
import { formatLongDuration, tracksWord } from '../lib/format';
import { CollectionHero } from '../components/CollectionHero';
import { AlbumCard, SectionHeader } from '../components/Cards';
import { Cover } from '../components/Cover';
import { TrackList } from '../components/TrackList';
import { NotFoundPage } from './NotFoundPage';

export function AlbumPage({ id }: { id: string }) {
  const tracks = useAppStore((state) => state.tracks);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const album = albums.find((item) => item.id === id);

  if (!album) return <NotFoundPage title="Альбом не найден" />;

  const albumTracks = tracksByIds(tracks, album.trackIds);
  const ids = albumTracks.map((track) => track.id);
  const totalDuration = albumTracks.reduce((total, track) => total + track.duration, 0);
  const otherAlbums = albums.filter(
    (item) => item.id !== album.id && item.artist === album.artist,
  );
  const artistHref = `#/artist/${artistIdFor(album.artist)}`;
  const seed = `${album.artist}|${album.title}`;

  return (
    <div className="page collection-page album-page">
      <CollectionHero
        kind="album"
        eyebrow={album.genre ? `Альбом · ${album.genre}` : 'Альбом'}
        title={album.title}
        meta={
          <>
            <a href={artistHref} className="hero-meta-link">
              {album.artist}
            </a>
            {album.year ? (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>{album.year}</span>
              </>
            ) : null}
            <span className="meta-dot" aria-hidden="true" />
            <span>{tracksWord(albumTracks.length)}</span>
            <span className="meta-dot" aria-hidden="true" />
            <span>{formatLongDuration(totalDuration)}</span>
          </>
        }
        seed={seed}
        backdropUrl={album.coverUrl}
        art={
          <Cover
            src={album.coverUrl}
            alt={`Обложка альбома «${album.title}»`}
            seed={seed}
            className="hero-cover"
            eager
            fallbackLabel={album.title}
          />
        }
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
          </>
        }
      />

      <TrackList
        tracks={albumTracks}
        contextIds={ids}
        showAlbum={false}
        showCover={false}
        className="album-track-list"
      />

      {otherAlbums.length > 0 && (
        <section className="collection-more">
          <SectionHeader title={`Ещё от ${album.artist}`} subtitle="Другие альбомы в вашей медиатеке" />
          <div className="cards-grid albums-grid">
            {otherAlbums.map((item) => (
              <AlbumCard key={item.id} album={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
