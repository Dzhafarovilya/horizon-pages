import {
  ArrowRight,
  AudioLines,
  Check,
  FileAudio,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../store';
import { isBrowserLibrarySupported } from '../lib/browser-library';
import { ruPlural, tracksWord } from '../lib/format';
import { Modal } from './Modal';
import { IosInstallNotice } from './IosInstallNotice';

export function AddMusicModal() {
  const open = useAppStore((state) => state.addMusicOpen);
  const tracks = useAppStore((state) => state.tracks);
  const sources = useAppStore((state) => state.sources);
  const importProgress = useAppStore((state) => state.importProgress);
  const libraryLoading = useAppStore((state) => state.libraryLoading);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const importDirectoryPicker = useAppStore((state) => state.importDirectoryPicker);
  const triggerFilesPicker = useAppStore((state) => state.triggerFilesPicker);
  const triggerBrowserFilesPicker = useAppStore((state) => state.triggerBrowserFilesPicker);
  const reconnectSources = useAppStore((state) => state.reconnectSources);
  const rescanLibrary = useAppStore((state) => state.rescanLibrary);
  const requestRemoveSource = useAppStore((state) => state.requestRemoveSource);
  const requestRemoveSessionTracks = useAppStore((state) => state.requestRemoveSessionTracks);

  const fsSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
  const browserSupported = isBrowserLibrarySupported();
  const showFolderOption = fsSupported || !browserSupported;
  const busy = !!importProgress || libraryLoading;
  const sessionCount = tracks.filter((track) => track.sourceId === 'session').length;
  const hasPersistentSources = sources.length > 0;

  const close = () => setAddMusicOpen(false);

  return (
    <Modal open={open} onClose={close} size="lg" labelledBy="add-music-title">
      <div className="modal-head">
        <div>
          <p className="eyebrow">Медиатека</p>
          <h2 id="add-music-title" className="modal-title">
            Добавить музыку
          </h2>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={close} aria-label="Закрыть окно" title="Закрыть">
          <X size={20} />
        </button>
      </div>

      <p className="modal-lead">
        Horizon читает теги, обложки, длительность и технические данные прямо из ваших файлов. Музыка не
        загружается в интернет и не требует аккаунта.
      </p>
      <IosInstallNotice />

      {importProgress && (
        <div className="modal-progress" role="status">
          <div className="modal-progress-row">
            <LoaderCircle size={17} className="spin" aria-hidden="true" />
            <span className="modal-progress-label">{importProgress.label}</span>
            <span className="modal-progress-count">
              {importProgress.total > 0 ? `${importProgress.done} / ${importProgress.total}` : '…'}
            </span>
          </div>
          <div className="progress-bar" aria-hidden="true">
            <span
              style={{
                width:
                  importProgress.total > 0
                    ? `${Math.min(100, (importProgress.done / importProgress.total) * 100)}%`
                    : '35%',
              }}
            />
          </div>
        </div>
      )}

      <div className="import-options">
        {!fsSupported && browserSupported && (
          <button
            type="button"
            className="import-option import-option-primary"
            onClick={triggerBrowserFilesPicker}
            disabled={busy}
            data-testid="pick-browser"
            data-autofocus
          >
            <span className="import-option-icon">
              <HardDrive size={24} />
            </span>
            <span className="import-option-copy">
              <span className="import-option-title">
                Сохранить в браузер
                <span className="pill pill-accent">Рекомендуем</span>
              </span>
              <span className="import-option-text">
                Скопируем выбранные треки в локальное хранилище браузера. После перезагрузки треки, обложки и
                плейлисты останутся на месте. Займёт место на устройстве.
              </span>
            </span>
            <ArrowRight size={19} className="import-option-arrow" />
          </button>
        )}

        {showFolderOption && (
          <button
            type="button"
            className={`import-option ${fsSupported ? 'import-option-primary' : ''}`}
            onClick={() => void importDirectoryPicker()}
            disabled={busy}
            data-testid="pick-folder"
            data-autofocus={fsSupported ? true : undefined}
          >
            <span className="import-option-icon">
              <FolderOpen size={24} />
            </span>
            <span className="import-option-copy">
              <span className="import-option-title">
                Папка с музыкой
                {fsSupported && <span className="pill pill-accent">Рекомендуем</span>}
              </span>
              <span className="import-option-text">
                {fsSupported
                  ? 'Найдём все треки и вложенные альбомы. Доступ сохранится после перезагрузки.'
                  : 'В этом браузере папка добавится до перезагрузки. Для постоянной библиотеки откройте Horizon в Chrome или Edge.'}
              </span>
            </span>
            <ArrowRight size={19} className="import-option-arrow" />
          </button>
        )}

        {fsSupported && browserSupported && (
          <button
            type="button"
            className="import-option"
            onClick={triggerBrowserFilesPicker}
            disabled={busy}
            data-testid="pick-browser"
          >
            <span className="import-option-icon">
              <HardDrive size={24} />
            </span>
            <span className="import-option-copy">
              <span className="import-option-title">Сохранить в браузер</span>
              <span className="import-option-text">
                Скопируем выбранные файлы в локальное хранилище браузера — они останутся после перезагрузки.
                Удобно, если браузер не сохраняет доступ к папке.
              </span>
            </span>
            <ArrowRight size={19} className="import-option-arrow" />
          </button>
        )}

        <button
          type="button"
          className="import-option"
          onClick={triggerFilesPicker}
          disabled={busy}
          data-testid="pick-files"
        >
          <span className="import-option-icon">
            <FileAudio size={23} />
          </span>
          <span className="import-option-copy">
            <span className="import-option-title">Отдельные файлы</span>
            <span className="import-option-text">
              FLAC, WAV, AIFF, M4A, AAC, MP3, OGG, OPUS. Файлы добавляются только до перезагрузки страницы.
              Для постоянного хранения выберите «Сохранить в браузер».
            </span>
          </span>
          <ArrowRight size={19} className="import-option-arrow" />
        </button>
      </div>

      <div className="import-quality">
        <span className="import-quality-icon" aria-hidden="true">
          <AudioLines size={17} />
        </span>
        <span className="import-quality-text">
          <strong>Звук без компромиссов.</strong> FLAC и WAV идут в плеер напрямую, AIFF упаковывается в WAV
          бит-в-бит — без перекодирования и потерь. Эквалайзер работает в 32-битном float.
        </span>
      </div>

      {(hasPersistentSources || sessionCount > 0) && (
        <section className="sources-section" aria-label="Подключённые источники">
          <div className="sources-head">
            <h3 className="sources-title">Источники</h3>
            <span className="sources-count">
              {sources.length > 0
                ? `${sources.length} ${ruPlural(sources.length, 'источник', 'источника', 'источников')}`
                : 'сессия'}
            </span>
          </div>
          <ul className="sources-list">
            {sources.map((source) => (
              <li className="source-row" key={source.id}>
                <span className="source-icon" aria-hidden="true">
                  {source.browser ? <HardDrive size={18} /> : <FolderOpen size={18} />}
                </span>
                <div className="source-copy">
                  <span className="source-name" title={source.name}>
                    {source.browser ? 'Музыка в браузере' : source.name}
                  </span>
                  <span className={`source-meta ${source.needsPermission ? 'is-warn' : ''}`}>
                    {source.needsPermission
                      ? 'Нужен доступ — браузер сбросил разрешение'
                      : source.trackCount > 0
                        ? `${source.browser ? 'Локальная копия · ' : ''}${tracksWord(source.trackCount)}`
                        : 'Аудиофайлы не найдены'}
                  </span>
                </div>
                {source.needsPermission && (
                  <button
                    type="button"
                    className="btn btn-accent btn-small source-connect"
                    onClick={() => void reconnectSources([source.id])}
                    disabled={busy}
                  >
                    Подключить
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn source-remove"
                  onClick={() => requestRemoveSource(source.id)}
                  aria-label={source.browser ? 'Удалить музыку из браузера' : `Отключить папку «${source.name}»`}
                  title={source.browser ? 'Удалить из браузера' : 'Отключить папку'}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
            {sessionCount > 0 && (
              <li className="source-row">
                <span className="source-icon" aria-hidden="true">
                  <FileAudio size={18} />
                </span>
                <div className="source-copy">
                  <span className="source-name">Временные файлы</span>
                  <span className="source-meta">{tracksWord(sessionCount)} · доступны до перезагрузки</span>
                </div>
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  onClick={requestRemoveSessionTracks}
                  disabled={busy}
                >
                  Убрать
                </button>
              </li>
            )}
          </ul>
        </section>
      )}

      <div className="modal-foot">
        <span className="privacy-note">
          <HardDrive size={15} aria-hidden="true" />
          Файлы остаются на вашем устройстве
        </span>
        {hasPersistentSources && (
          <button
            type="button"
            className="btn btn-quiet btn-small"
            onClick={() => void rescanLibrary()}
            disabled={busy}
          >
            <RefreshCw size={15} className={busy ? 'spin' : ''} />
            Обновить библиотеку
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-small modal-done" onClick={close}>
          <Check size={15} />
          Готово
        </button>
      </div>
    </Modal>
  );
}
