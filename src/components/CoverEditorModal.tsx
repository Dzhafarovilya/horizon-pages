import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Check, ImagePlus, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { useAppStore } from '../store';
import { albumGroupKey } from '../lib/collections';
import { prepareCustomCover } from '../lib/cover-upload';
import { tracksWord } from '../lib/format';
import { Cover } from './Cover';
import { Modal } from './Modal';

export function CoverEditorModal() {
  const trackId = useAppStore((state) => state.coverEditorTrackId);
  const tracks = useAppStore((state) => state.tracks);
  const close = useAppStore((state) => state.closeCoverEditor);
  const saveTrackCover = useAppStore((state) => state.saveTrackCover);
  const removeTrackCover = useAppStore((state) => state.removeTrackCover);

  const track = trackId ? tracks.find((item) => item.id === trackId) : undefined;
  const albumCount = useMemo(
    () => (track ? tracks.filter((item) => albumGroupKey(item) === albumGroupKey(track)).length : 0),
    [tracks, track],
  );

  const [processed, setProcessed] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [applyAlbum, setApplyAlbum] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const dragDepth = useRef(0);

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setProcessed(null);
  };

  useEffect(() => {
    clearPreview();
    setError('');
    setBusy(false);
    setAnalyzing(false);
    setApplyAlbum(false);
    setDragOver(false);
    dragDepth.current = 0;
    if (inputRef.current) inputRef.current.value = '';
  }, [trackId]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  if (!track) return null;
  const coverSeed = `${track.albumArtist || track.artist}|${track.album}`;
  const hasCover = !!track.coverUrl;

  const handleFile = async (file: File | undefined): Promise<void> => {
    if (!file || analyzing || busy) return;
    setError('');
    setAnalyzing(true);
    try {
      const prepared = await prepareCustomCover(file);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(prepared.blob);
      previewUrlRef.current = url;
      setPreviewUrl(url);
      setProcessed(prepared.blob);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Не удалось обработать изображение.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files);
    const image = files.find((file) => file.type.startsWith('image/')) ?? files[0];
    if (image) void handleFile(image);
    else setError('Перетащите файл изображения: JPG, PNG или WebP.');
  };

  const handleSave = async (): Promise<void> => {
    if (!processed || busy || analyzing) return;
    setBusy(true);
    const ok = await saveTrackCover(track.id, processed, applyAlbum && albumCount > 1);
    setBusy(false);
    if (ok) close();
  };

  const handleRemove = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    await removeTrackCover(track.id);
    setBusy(false);
    close();
  };

  return (
    <Modal open onClose={close} size="md" labelledBy="cover-editor-title" className="cover-modal">
      <div className="modal-head">
        <div>
          <p className="eyebrow">Оформление</p>
          <h2 id="cover-editor-title" className="modal-title">
            Обложка трека
          </h2>
        </div>
        <button
          type="button"
          className="icon-btn modal-close"
          onClick={close}
          aria-label="Закрыть редактор обложки"
          title="Закрыть"
          disabled={busy}
        >
          <X size={20} />
        </button>
      </div>

      <div className="cover-editor-track">
        <span className="cover-editor-track-icon" aria-hidden="true">
          <ImagePlus size={18} />
        </span>
        <div className="cover-editor-track-copy">
          <span className="cover-editor-track-title">{track.title}</span>
          <span className="cover-editor-track-meta">
            {track.artist} · {track.album}
          </span>
        </div>
        {track.customCover && (
          <span className="cover-editor-badge">
            <Check size={11} /> своя обложка
          </span>
        )}
      </div>

      <div
        className={`cover-dropzone ${dragOver ? 'is-dragging' : ''}`}
        onDragEnter={(event) => {
          event.preventDefault();
          dragDepth.current += 1;
          setDragOver(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragOver(false);
        }}
        onDrop={handleDrop}
      >
        <div className="cover-editor-preview">
          {previewUrl ? (
            <img src={previewUrl} alt="Предпросмотр новой обложки" draggable={false} />
          ) : (
            <Cover
              src={track.coverUrl}
              alt={`Обложка «${track.title}»`}
              seed={coverSeed}
              className="cover-editor-cover"
              fallbackLabel={track.title}
              eager
            />
          )}
          {analyzing && (
            <span className="cover-editor-analyzing" role="status">
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
              Обрабатываем…
            </span>
          )}
          {previewUrl && !analyzing && <span className="cover-editor-preview-tag">Предпросмотр</span>}
        </div>

        <div className="cover-editor-side">
          <p className="cover-editor-lead">
            {hasCover
              ? 'Замените обложку трека своим изображением — оно обрежется в квадрат по центру.'
              : 'У этого трека нет встроенной обложки. Добавьте своё изображение — оно появится в медиатеке и плеере.'}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp"
            className="cover-file-input"
            data-testid="cover-file-input"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void handleFile(file);
            }}
          />
          <button
            type="button"
            className="btn btn-accent cover-editor-pick"
            onClick={() => inputRef.current?.click()}
            disabled={busy || analyzing}
            data-autofocus
            data-testid="cover-pick"
          >
            {analyzing ? <LoaderCircle size={17} className="spin" /> : <ImagePlus size={17} />}
            {processed ? 'Другое изображение' : hasCover ? 'Заменить изображение' : 'Выбрать изображение'}
          </button>
          <p className="cover-editor-hint">
            JPG, PNG, WebP, AVIF, GIF или BMP · до 20 МБ. Можно перетащить картинку прямо сюда.
          </p>
          <p className="cover-editor-note">
            Обложка хранится в браузере и не изменяет музыкальный файл на диске.
          </p>
          {processed && (
            <button
              type="button"
              className="btn btn-quiet btn-small cover-editor-clear"
              onClick={() => {
                clearPreview();
                setError('');
              }}
              disabled={busy}
            >
              Отменить выбор
            </button>
          )}
          {error && (
            <p className="cover-editor-error" role="alert">
              {error}
            </p>
          )}
        </div>
        {dragOver && (
          <div className="cover-drop-hint" aria-hidden="true">
            <ImagePlus size={26} />
            Отпустите, чтобы использовать как обложку
          </div>
        )}
      </div>

      {albumCount > 1 && (
        <label className="cover-album-option">
          <input
            type="checkbox"
            checked={applyAlbum}
            onChange={(event) => setApplyAlbum(event.target.checked)}
            data-testid="cover-apply-album"
          />
          <span className="cover-album-copy">
            <strong>Применить ко всему альбому</strong>
            <small>
              «{track.album}» · {tracksWord(albumCount)}
            </small>
          </span>
        </label>
      )}

      {track.customCover && (
        <div className="cover-editor-restore">
          <button
            type="button"
            className="btn btn-quiet btn-small"
            onClick={() => void handleRemove()}
            disabled={busy}
            data-testid="cover-remove"
          >
            <RotateCcw size={14} />
            {track.baseCoverUrl ? 'Вернуть исходную обложку' : 'Убрать обложку'}
          </button>
          <span className="cover-editor-restore-note">
            {track.baseCoverUrl
              ? 'Вернётся обложка из тегов файла.'
              : 'Трек вернётся к сгенерированной обложке.'}
          </span>
        </div>
      )}

      <div className="form-actions cover-editor-actions">
        <button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>
          Отмена
        </button>
        <button
          type="button"
          className="btn btn-accent"
          onClick={() => void handleSave()}
          disabled={!processed || busy || analyzing}
          data-testid="cover-save"
        >
          {busy ? <LoaderCircle size={17} className="spin" /> : <ImagePlus size={17} />}
          {applyAlbum && albumCount > 1 ? `Сохранить для альбома` : 'Сохранить обложку'}
        </button>
      </div>
    </Modal>
  );
}
