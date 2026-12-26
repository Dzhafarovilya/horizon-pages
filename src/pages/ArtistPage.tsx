import { useMemo } from 'react';
import { Play, Shuffle } from 'lucide-react';
import { useAppStore } from '../store';
import { buildAlbums, buildArtists, tracksByIds } from '../lib/collections';
import { albumsWord, tracksWord } from '../lib/format';
import { CollectionHero } from '../components/CollectionHero';
import { AlbumCard, SectionHeader } from '../components/Cards';
import { Cover } from '../components/Cover';
import { TrackList } from '../components/TrackList';
import { NotFoundPage } from './NotFoundPage';

export function ArtistPage({ id }: { id: string }) {
  const tracks = useAppStore((state) => state.tracks);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks, albums), [tracks, albums]);
  const artist = artists.find((item) => item.id === id);

  if (!artist) return <NotFoundPage title="Исполнитель не найден" />;

  const artistTracks = tracksByIds(tracks, artist.trackIds);
  const ids = artistTracks.map((track) => track.id);
  const artistAlbums = artist.albumIds
    .map((albumId) => albums.find((album) => album.id === albumId))
    .filter((album): album is NonNullable<typeof album> => !!album);
  const cover = artist.coverUrl;

  return (
    <div className="page collection-page artist-page">
      <CollectionHero
        kind="artist"
        eyebrow="Исполнитель"
        title={artist.name}
        meta={
          <>
            <span>{tracksWord(artistTracks.length)}</span>
            {artistAlbums.length > 0 && (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>{albumsWord(artistAlbums.length)}</span>
              </>
            )}
          </>
        }
        seed={artist.name}
        backdropUrl={cover}
        art={
          <Cover
            src={cover}
            alt={`Фото исполнителя ${artist.name}`}
            seed={artist.name}
            className="hero-cover"
            eager
            fallbackLabel={artist.name}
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

      <section className="artist-tracks">
        <SectionHeader title="Треки" subtitle={tracksWord(artistTracks.length)} />
        <TrackList
          tracks={artistTracks}
          contextIds={ids}
          showAlbum
          showCover={false}
        />
      </section>

      {artistAlbums.length > 0 && (
        <section className="collection-more">
          <SectionHeader title="Альбомы" subtitle={albumsWord(artistAlbums.length)} />
          <div className="cards-grid albums-grid">
            {artistAlbums.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
