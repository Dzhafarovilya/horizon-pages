import { useEffect, useState, type FormEvent } from 'react';
import { Check, CircleAlert, ListMusic, Plus, X } from 'lucide-react';
import { useAppStore } from '../store';
import { tracksWord } from '../lib/format';
import { Modal } from './Modal';
import { PlaylistCover } from './Cards';

export function CreatePlaylistModal() {
  const modal = useAppStore((state) => state.playlistModal);
  const playlists = useAppStore((state) => state.playlists);
  const tracks = useAppStore((state) => state.tracks);
  const closePlaylistModal = useAppStore((state) => state.closePlaylistModal);
  const createPlaylist = useAppStore((state) => state.createPlaylist);
  const updatePlaylist = useAppStore((state) => state.updatePlaylist);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const editing = modal?.mode === 'edit' ? playlists.find((playlist) => playlist.id === modal.playlistId) : undefined;
  const addedTrack = modal?.addTrackId ? tracks.find((track) => track.id === modal.addTrackId) : undefined;

  useEffect(() => {
    if (!modal) return;
    if (modal.mode === 'edit') {
      const playlist = playlists.find((item) => item.id === modal.playlistId);
      setName(playlist?.name ?? '');
      setDescription(playlist?.description ?? '');
    } else {
      setName('');
      setDescription('');
    }
    setError('');
    // Reset only when the modal target changes, not while the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal]);

  const open = !!modal && (modal.mode === 'create' || !!editing);
  const close = () => closePlaylistModal();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!modal) return;
    if (!name.trim()) {
      setError('Придумайте название — хотя бы одно слово');
      return;
    }
    if (modal.mode === 'edit' && editing) {
      updatePlaylist(editing.id, { name, description });
    } else {
      createPlaylist({ name, description, addTrackId: modal.addTrackId });
    }
  };

  return (
    <Modal open={open} onClose={close} size="sm" labelledBy="playlist-modal-title">
      <div className="modal-head">
        <div>
          <p className="eyebrow">{modal?.mode === 'edit' ? 'Настройки' : 'Новая подборка'}</p>
          <h2 id="playlist-modal-title" className="modal-title">
            {modal?.mode === 'edit' ? 'Редактировать плейлист' : 'Создать плейлист'}
          </h2>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={close} aria-label="Закрыть окно" title="Закрыть">
          <X size={20} />
        </button>
      </div>

      <form className="playlist-form" onSubmit={handleSubmit} noValidate>
        {addedTrack && (
          <div className="playlist-form-track">
            <span className="playlist-form-track-icon">
              <ListMusic size={16} />
            </span>
            <span>
              Трек «{addedTrack.title}» будет добавлен в новый плейлист
            </span>
          </div>
        )}
        <label className="field">
          <span className="field-label">Название</span>
          <input
            type="text"
            className={`field-input ${error ? 'has-error' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError('');
            }}
            placeholder="Например, «Дорога домой»"
            maxLength={60}
            autoComplete="off"
            data-autofocus
            aria-invalid={!!error}
            aria-describedby={error ? 'playlist-name-error' : undefined}
          />
          {error ? (
            <span className="field-error" id="playlist-name-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="field-hint">{name.length}/60</span>
          )}
        </label>
        <label className="field">
          <span className="field-label">
            Описание <span className="field-optional">необязательно</span>
          </span>
          <textarea
            className="field-input field-textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Что объединяет эти треки?"
            rows={3}
            maxLength={240}
          />
        </label>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={close}>
            Отмена
          </button>
          <button type="submit" className="btn btn-accent">
            {modal?.mode === 'edit' ? <Check size={17} /> : <Plus size={17} />}
            {modal?.mode === 'edit' ? 'Сохранить' : 'Создать плейлист'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PlaylistPicker() {
  const trackId = useAppStore((state) => state.playlistPicker);
  const tracks = useAppStore((state) => state.tracks);
  const playlists = useAppStore((state) => state.playlists);
  const closePlaylistPicker = useAppStore((state) => state.closePlaylistPicker);
  const addToPlaylist = useAppStore((state) => state.addToPlaylist);
  const openPlaylistModal = useAppStore((state) => state.openPlaylistModal);

  const track = trackId ? tracks.find((item) => item.id === trackId) : undefined;
  const open = !!track;
  const close = () => closePlaylistPicker();
  const available = new Set(tracks.map((item) => item.id));

  return (
    <Modal open={open} onClose={close} size="sm" overlayClassName="modal-layer-upper" labelledBy="playlist-picker-title">
      <div className="modal-head">
        <div>
          <p className="eyebrow">В подборку</p>
          <h2 id="playlist-picker-title" className="modal-title">
            Добавить в плейлист
          </h2>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={close} aria-label="Закрыть окно" title="Закрыть">
          <X size={20} />
        </button>
      </div>

      {track && (
        <div className="picker-track">
          <span className="picker-track-dot" aria-hidden="true" />
          <span className="picker-track-copy">
            <span className="picker-track-title">{track.title}</span>
            <span className="picker-track-artist">{track.artist}</span>
          </span>
        </div>
      )}

      {playlists.length === 0 ? (
        <div className="picker-empty">
          <span className="picker-empty-icon">
            <ListMusic size={24} />
          </span>
          <p className="picker-empty-title">Плейлистов пока нет</p>
          <p className="picker-empty-text">Создайте первую подборку — трек сразу окажется в ней.</p>
        </div>
      ) : (
        <ul className="picker-list">
          {playlists.map((playlist) => {
            const included = !!trackId && playlist.trackIds.includes(trackId);
            const count = playlist.trackIds.filter((id) => available.has(id)).length;
            return (
              <li key={playlist.id}>
                <button
                  type="button"
                  className={`picker-row ${included ? 'is-included' : ''}`}
                  onClick={() => {
                    if (trackId && !included) addToPlaylist(playlist.id, trackId);
                  }}
                  disabled={included}
                  aria-label={
                    included
                      ? `«${playlist.name}» уже содержит этот трек`
                      : `Добавить трек в плейлист «${playlist.name}»`
                  }
                >
                  <PlaylistCover playlist={playlist} tracks={tracks} className="picker-cover" decorative />
                  <span className="picker-copy">
                    <span className="picker-name">{playlist.name}</span>
                    <span className="picker-meta">
                      {count > 0 ? tracksWord(count) : 'Пока пусто'}
                      {included ? ' · уже добавлен' : ''}
                    </span>
                  </span>
                  <span className="picker-mark" aria-hidden="true">
                    {included ? <Check size={18} /> : <Plus size={18} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="picker-foot">
        <button
          type="button"
          className="btn btn-outline btn-block"
          onClick={() => {
            if (!trackId) return;
            openPlaylistModal({ mode: 'create', addTrackId: trackId });
          }}
        >
          <Plus size={17} />
          Новый плейлист
        </button>
      </div>
    </Modal>
  );
}

export function ConfirmDialog() {
  const confirm = useAppStore((state) => state.confirm);
  const closeConfirm = useAppStore((state) => state.closeConfirm);

  const handleConfirm = () => {
    if (!confirm) return;
    const action = confirm.onConfirm;
    action();
    if (useAppStore.getState().confirm === confirm) closeConfirm();
  };

  return (
    <Modal open={!!confirm} onClose={closeConfirm} size="sm" overlayClassName="modal-layer-top" labelledBy="confirm-title">
      {confirm && (
        <>
          <div className="confirm-top">
            <span className={`confirm-icon ${confirm.danger ? 'is-danger' : ''}`} aria-hidden="true">
              <CircleAlert size={22} />
            </span>
            <button
              type="button"
              className="icon-btn modal-close"
              onClick={closeConfirm}
              aria-label="Закрыть окно"
              title="Закрыть"
            >
              <X size={20} />
            </button>
          </div>
          <h2 id="confirm-title" className="modal-title confirm-title">
            {confirm.title}
          </h2>
          <p className="confirm-message">{confirm.message}</p>
          <div className="form-actions confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={closeConfirm} data-autofocus>
              {confirm.cancelLabel ?? 'Отмена'}
            </button>
            <button
              type="button"
              className={`btn ${confirm.danger ? 'btn-danger' : 'btn-accent'}`}
              onClick={handleConfirm}
            >
              {confirm.confirmLabel ?? 'Подтвердить'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
