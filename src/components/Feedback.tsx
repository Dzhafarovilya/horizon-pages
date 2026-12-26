import { createPortal } from 'react-dom';
import { Check, CircleAlert, FolderOpen, Info, LoaderCircle, Upload } from 'lucide-react';
import { useAppStore } from '../store';
import { Brand } from './Logo';

export function BootSplash() {
  const progress = useAppStore((state) => state.importProgress);
  const percent = progress && progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : null;
  const label =
    progress?.label ??
    (progress ? 'Собираем медиатеку…' : 'Настраиваем вашу медиатеку…');
  return (
    <div className="boot-splash" role="status" aria-live="polite">
      <div className="boot-glow boot-glow-one" aria-hidden="true" />
      <div className="boot-glow boot-glow-two" aria-hidden="true" />
      <div className="boot-content">
        <div className="boot-brand">
          <Brand />
        </div>
        <p className="boot-eyebrow">Тёмная сторона звука</p>
        <div className="boot-loader">
          <div className="boot-loader-row">
            <span className="boot-loader-label">
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
              {label}
            </span>
            {progress && progress.total > 0 && (
              <span className="boot-loader-count">
                {progress.done} / {progress.total}
              </span>
            )}
          </div>
          <div className={`boot-progress ${percent === null ? 'is-indeterminate' : ''}`} aria-hidden="true">
            <span style={percent === null ? undefined : { width: `${percent}%` }} />
          </div>
        </div>
      </div>
      <div className="boot-waves" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

export function ImportPill() {
  const progress = useAppStore((state) => state.importProgress);
  if (!progress) return null;
  const percent = progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : null;
  return (
    <div className="import-pill" role="status" aria-live="polite" data-testid="import-progress">
      <LoaderCircle size={17} className="spin import-pill-spinner" aria-hidden="true" />
      <div className="import-pill-copy">
        <div className="import-pill-row">
          <span className="import-pill-label">{progress.label}</span>
          {progress.total > 0 && (
            <span className="import-pill-count">
              {progress.done} / {progress.total}
            </span>
          )}
        </div>
        <div className={`import-pill-bar ${percent === null ? 'is-indeterminate' : ''}`} aria-hidden="true">
          <span style={percent === null ? undefined : { width: `${percent}%` }} />
        </div>
      </div>
    </div>
  );
}

export function ReconnectBanner() {
  const sources = useAppStore((state) => state.sources);
  const libraryLoading = useAppStore((state) => state.libraryLoading);
  const importProgress = useAppStore((state) => state.importProgress);
  const reconnectSources = useAppStore((state) => state.reconnectSources);
  const pending = sources.filter((source) => source.needsPermission);
  if (pending.length === 0) return null;
  const busy = libraryLoading || !!importProgress;
  const first = pending[0];
  const message =
    pending.length === 1
      ? `Нужен доступ к папке «${first.name}», чтобы снова показать её треки. Браузер сбрасывает разрешение после перезапуска.`
      : `Нужен доступ к сохранённым папкам (${pending.length}), чтобы снова показать треки. Браузер сбрасывает разрешение после перезапуска.`;
  return (
    <div className="reconnect-banner" role="status">
      <span className="reconnect-icon" aria-hidden="true">
        <FolderOpen size={19} />
      </span>
      <p className="reconnect-text">{message}</p>
      <button
        type="button"
        className="btn btn-accent btn-small reconnect-btn"
        onClick={() => void reconnectSources(pending.map((source) => source.id))}
        disabled={busy}
      >
        {busy ? <LoaderCircle size={15} className="spin" /> : null}
        {busy ? 'Подключаем…' : pending.length === 1 ? 'Подключить папку' : 'Подключить доступ'}
      </button>
    </div>
  );
}

export function Toasts() {
  const toasts = useAppStore((state) => state.toasts);
  const dismissToast = useAppStore((state) => state.dismissToast);
  if (toasts.length === 0) return null;

  return createPortal(
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <button
          type="button"
          key={toast.id}
          className={`toast toast-${toast.tone}`}
          onClick={() => dismissToast(toast.id)}
          aria-label={`${toast.message}. Нажмите, чтобы скрыть`}
        >
          <span className="toast-icon" aria-hidden="true">
            {toast.tone === 'success' ? (
              <Check size={15} />
            ) : toast.tone === 'error' ? (
              <CircleAlert size={16} />
            ) : (
              <Info size={16} />
            )}
          </span>
          <span className="toast-message">{toast.message}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

export function DropOverlay() {
  const active = useAppStore((state) => state.dragActive);
  if (!active) return null;
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-card">
        <span className="drop-icon">
          <Upload size={30} />
        </span>
        <p className="drop-eyebrow">Добавить в Horizon</p>
        <h2 className="drop-title">Отпустите, чтобы добавить музыку</h2>
        <p className="drop-text">
          Папка попадёт в медиатеку и останется после перезагрузки. Отдельные файлы доступны до закрытия вкладки.
        </p>
        <div className="drop-formats">MP3 · FLAC · WAV · M4A · AAC · OGG · OPUS</div>
      </div>
    </div>
  );
}
