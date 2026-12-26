import { createPortal } from 'react-dom';
import { ListMusic, X } from 'lucide-react';
import { useAppStore } from '../store';
import { formatTime, tracksWord } from '../lib/format';
import { Cover } from './Cover';

export function QueueDrawer() {
  const open = useAppStore((state) => state.queueOpen);
  const tracks = useAppStore((state) => state.tracks);
  const queue = useAppStore((state) => state.queue);
  const queueIndex = useAppStore((state) => state.queueIndex);
  const currentTrackId = useAppStore((state) => state.currentTrackId);
  const isPlaying = useAppStore((state) => state.isPlaying);
  const setQueueOpen = useAppStore((state) => state.setQueueOpen);
  const jumpToQueueIndex = useAppStore((state) => state.jumpToQueueIndex);
  const removeFromQueue = useAppStore((state) => state.removeFromQueue);
  const clearUpcoming = useAppStore((state) => state.clearUpcoming);
  const closeContextMenu = useAppStore((state) => state.closeContextMenu);

  if (!open) return null;

  const current = currentTrackId ? tracks.find((track) => track.id === currentTrackId) : undefined;
  const upcoming = queue
    .map((id, index) => ({ track: tracks.find((item) => item.id === id), index }))
    .filter((item) => item.index > queueIndex && !!item.track);

  const close = () => {
    closeContextMenu();
    setQueueOpen(false);
  };

  return createPortal(
    <div className="queue-layer" role="presentation">
      <button type="button" className="queue-backdrop" onClick={close} aria-label="Закрыть очередь" />
      <aside className="queue-drawer" role="dialog" aria-modal="true" aria-label="Очередь воспроизведения" data-testid="queue-drawer">
        <header className="queue-head">
          <div>
            <p className="eyebrow">Воспроизведение</p>
            <h2 className="queue-title">Очередь</h2>
          </div>
          <button type="button" className="icon-btn queue-close" onClick={close} aria-label="Закрыть очередь" title="Закрыть">
            <X size={20} />
          </button>
        </header>

        <div className="queue-scroll">
          {current && (
            <section className="queue-section" aria-label="Сейчас играет">
              <div className="queue-section-head">
                <span className="queue-label">Сейчас играет</span>
                <span className={`queue-now-eq ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="queue-current">
                <Cover
                  src={current.coverUrl}
                  alt={`Обложка: ${current.album}`}
                  seed={`${current.albumArtist || current.artist}|${current.album}`}
                  className="queue-cover"
                  decorative
                  fallbackLabel={current.title}
                />
                <div className="queue-copy">
                  <span className="queue-track-title" title={current.title}>
                    {current.title}
                  </span>
                  <span className="queue-track-artist" title={current.artist}>
                    {current.artist}
                  </span>
                </div>
                <span className="queue-time">{formatTime(current.duration)}</span>
              </div>
            </section>
          )}

          <section className="queue-section" aria-label="Далее">
            <div className="queue-section-head">
              <span className="queue-label">
                Далее{upcoming.length > 0 ? <span className="queue-upcoming-count"> · {tracksWord(upcoming.length)}</span> : null}
              </span>
              {upcoming.length > 0 && (
                <button type="button" className="queue-clear" onClick={clearUpcoming}>
                  Очистить
                </button>
              )}
            </div>

            {upcoming.length === 0 ? (
              <div className="queue-empty">
                <span className="queue-empty-icon">
                  <ListMusic size={24} />
                </span>
                <p className="queue-empty-title">Здесь пока тихо</p>
                <p className="queue-empty-text">
                  Нажмите <span className="inline-more">⋯</span> у трека и выберите «Добавить в очередь» или «Играть следующим».
                </p>
              </div>
            ) : (
              <div className="queue-list">
                {upcoming.map(({ track, index }) => {
                  if (!track) return null;
                  return (
                    <div className="queue-item" key={`${track.id}-${index}`}>
                      <button
                        type="button"
                        className="queue-item-main"
                        onClick={() => jumpToQueueIndex(index)}
                        title={`Слушать: ${track.title}`}
                      >
                        <Cover
                          src={track.coverUrl}
                          alt=""
                          seed={`${track.albumArtist || track.artist}|${track.album}`}
                          className="queue-cover queue-cover-small"
                          decorative
                          fallbackLabel={track.title}
                        />
                        <span className="queue-copy">
                          <span className="queue-track-title" title={track.title}>
                            {track.title}
                          </span>
                          <span className="queue-track-artist" title={track.artist}>
                            {track.artist}
                          </span>
                        </span>
                        <span className="queue-time">{formatTime(track.duration)}</span>
                      </button>
                      <button
                        type="button"
                        className="queue-remove"
                        onClick={() => removeFromQueue(index)}
                        aria-label={`Убрать «${track.title}» из очереди`}
                        title="Убрать из очереди"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <footer className="queue-foot">
          <span className="local-dot" aria-hidden="true" />
          Очередь живёт, пока открыта вкладка
        </footer>
      </aside>
    </div>,
    document.body,
  );
}
