import { useMemo } from 'react';
import { Heart, Play, Shuffle } from 'lucide-react';
import { useAppStore } from '../store';
import { getLikedTracks } from '../lib/collections';
import { formatLongDuration, tracksWord } from '../lib/format';
import { CollectionHero } from '../components/CollectionHero';
import { LikedCover } from '../components/Cards';
import { TrackList } from '../components/TrackList';

export function LikedPage() {
  const tracks = useAppStore((state) => state.tracks);
  const likedIds = useAppStore((state) => state.likedIds);
  const playContext = useAppStore((state) => state.playContext);
  const shufflePlay = useAppStore((state) => state.shufflePlay);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);

  const likedTracks = useMemo(() => getLikedTracks(tracks, likedIds), [tracks, likedIds]);
  const ids = likedTracks.map((track) => track.id);
  const totalDuration = likedTracks.reduce((total, track) => total + track.duration, 0);

  return (
    <div className="page collection-page liked-page">
      <CollectionHero
        kind="liked"
        eyebrow="Ваша коллекция"
        title="Любимые треки"
        description="Треки, к которым хочется возвращаться. Всё, что вы отметили сердечком, собрано здесь."
        meta={
          <>
            <span>Вы</span>
            <span className="meta-dot" aria-hidden="true" />
            <span>{tracksWord(likedTracks.length)}</span>
            {likedTracks.length > 0 && (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>{formatLongDuration(totalDuration)}</span>
              </>
            )}
          </>
        }
        seed="horizon-liked"
        art={<LikedCover className="hero-cover" />}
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

      {likedTracks.length === 0 ? (
        <div className="liked-empty">
          <span className="liked-empty-icon" aria-hidden="true">
            <Heart size={26} />
          </span>
          <h2>Пока ни одного любимого трека</h2>
          <p>
            Нажмите на сердечко рядом с треком — он появится здесь. Любимые треки не теряются после перезагрузки, а
            если папка отключена, вернутся вместе с ней.
          </p>
          {tracks.length > 0 ? (
            <a href="#/library/tracks" className="btn btn-accent">
              Перейти к трекам
            </a>
          ) : (
            <button type="button" className="btn btn-accent" onClick={() => setAddMusicOpen(true)}>
              Добавить музыку
            </button>
          )}
        </div>
      ) : (
        <>
          <TrackList tracks={likedTracks} contextIds={ids} showAlbum showCover />
          <p className="library-tip">
            Сердечко у трека убирает его из коллекции. Чтобы добавить его снова, нажмите сердечко ещё раз.
          </p>
        </>
      )}
    </div>
  );
}
