import { useMemo, type CSSProperties } from 'react';
import { AudioLines, RefreshCw, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useAppStore } from '../store';
import { Modal } from './Modal';
import { isIOSDevice } from '../lib/platform';
import {
  EQ_BAND_NAMES,
  EQ_CATEGORY_LABELS,
  EQ_LABELS,
  EQ_MAX_GAIN,
  EQ_MAX_PREAMP,
  EQ_MIN_GAIN,
  EQ_MIN_PREAMP,
  EQ_PRESETS,
  getEqPreset,
  getPresetForGenre,
  type EqCategory,
} from '../lib/equalizer';
import { getTrackQuality } from '../lib/quality';

const CATEGORY_ORDER: EqCategory[] = ['base', 'genre', 'tone'];

function formatDb(value: number): string {
  if (Math.abs(value) < 0.05) return '0';
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`;
}

function sliderGradient(value: number): string {
  const pct = Math.max(0, Math.min(100, ((value - EQ_MIN_GAIN) / (EQ_MAX_GAIN - EQ_MIN_GAIN)) * 100));
  const base = 'rgba(255, 226, 232, 0.13)';
  if (value >= 0) {
    return `linear-gradient(to right, ${base} 0%, ${base} 50%, #d06a80 50%, #b22c4b ${pct}%, ${base} ${pct}%, ${base} 100%)`;
  }
  return `linear-gradient(to right, ${base} 0%, ${base} ${pct}%, #8d243d ${pct}%, #b22c4b 50%, ${base} 50%, ${base} 100%)`;
}

function buildCurvePath(gains: number[]): { line: string; area: string; points: Array<{ x: number; y: number }> } {
  const width = 640;
  const height = 132;
  const baseline = 66;
  const amp = 4.1;
  const points = gains.map((gain, index) => ({
    x: 22 + (index * (width - 44)) / (gains.length - 1),
    y: baseline - gain * amp,
  }));
  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const current = points[i];
    const next = points[i + 1];
    const midX = (current.x + next.x) / 2;
    line += ` C ${midX.toFixed(1)} ${current.y.toFixed(1)}, ${midX.toFixed(1)} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
  }
  const area = `${line} L ${points[points.length - 1].x.toFixed(1)} ${height - 8} L ${points[0].x.toFixed(1)} ${height - 8} Z`;
  return { line, area, points };
}

function EqCurve({ gains, muted }: { gains: number[]; muted: boolean }) {
  const { line, area, points } = useMemo(() => buildCurvePath(gains), [gains]);
  return (
    <svg className="eq-curve" viewBox="0 0 640 132" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="eq-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b52a48" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#b52a48" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="eq-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#c2586e" />
          <stop offset="50%" stopColor="#f0a5b3" />
          <stop offset="100%" stopColor="#c2586e" />
        </linearGradient>
      </defs>
      {[24, 48, 66, 84, 108].map((y) => (
        <line
          key={y}
          x1="12"
          x2="628"
          y1={y}
          y2={y}
          className={y === 66 ? 'eq-grid-zero' : 'eq-grid-line'}
        />
      ))}
      {points.map((point, index) => (
        <line
          key={EQ_LABELS[index]}
          x1={point.x}
          x2={point.x}
          y1="14"
          y2="118"
          className="eq-grid-vertical"
        />
      ))}
      <path d={area} fill="url(#eq-area)" opacity={muted ? 0.2 : 1} />
      <path d={line} fill="none" stroke="url(#eq-line)" strokeWidth="2.4" strokeLinecap="round" opacity={muted ? 0.35 : 1} />
      {points.map((point, index) => (
        <circle
          key={EQ_LABELS[index]}
          cx={point.x}
          cy={point.y}
          r="4.2"
          className="eq-curve-dot"
          opacity={muted ? 0.35 : 1}
        />
      ))}
    </svg>
  );
}

export function EqualizerPanel() {
  const open = useAppStore((state) => state.eqOpen);
  const setEqOpen = useAppStore((state) => state.setEqOpen);
  const tracks = useAppStore((state) => state.tracks);
  const currentTrackId = useAppStore((state) => state.currentTrackId);
  const iosBackgroundAudio = isIOSDevice();
  const eqEnabled = useAppStore((state) => state.eqEnabled) && !iosBackgroundAudio;
  const eqAuto = useAppStore((state) => state.eqAuto);
  const eqPresetId = useAppStore((state) => state.eqPresetId);
  const eqBandGains = useAppStore((state) => state.eqBandGains);
  const eqPreamp = useAppStore((state) => state.eqPreamp);
  const toggleEqEnabled = useAppStore((state) => state.toggleEqEnabled);
  const toggleEqAuto = useAppStore((state) => state.toggleEqAuto);
  const selectEqPreset = useAppStore((state) => state.selectEqPreset);
  const setEqBand = useAppStore((state) => state.setEqBand);
  const setEqPreamp = useAppStore((state) => state.setEqPreamp);
  const resetEq = useAppStore((state) => state.resetEq);

  const track = currentTrackId ? tracks.find((item) => item.id === currentTrackId) : undefined;
  const quality = track ? getTrackQuality(track) : undefined;
  const autoPreset = getPresetForGenre(track?.genre);
  const activePreset = eqPresetId === 'custom' ? undefined : getEqPreset(eqPresetId);
  const activeName = eqPresetId === 'custom' ? 'Пользовательская настройка' : activePreset?.name ?? 'Horizon';
  const activeDescription =
    eqPresetId === 'custom'
      ? 'Вы вручную изменили полосы или предусиление. Выберите пресет или включите авто, чтобы вернуться к готовому звуку.'
      : activePreset?.description ?? '';
  const displayedGains = eqEnabled ? eqBandGains : eqBandGains.map(() => 0);
  const preampPercent = ((eqPreamp - EQ_MIN_PREAMP) / (EQ_MAX_PREAMP - EQ_MIN_PREAMP)) * 100;

  return (
    <Modal open={open} onClose={() => setEqOpen(false)} size="xl" labelledBy="eq-title" className="eq-modal">
      <div className="eq-head">
        <div className="eq-head-copy">
          <p className="eyebrow">Звук</p>
          <h2 id="eq-title" className="modal-title">
            Эквалайзер
          </h2>
          <p className="eq-lead">
            10 полос · предусиление · Web Audio 32-bit float. Обработка идёт после декодера — файл не
            перекодируется.
          </p>
        </div>
        <div className="eq-head-actions">
          <button
            type="button"
            className={`eq-power ${eqEnabled ? 'is-on' : ''}`}
            onClick={toggleEqEnabled}
            disabled={iosBackgroundAudio}
            aria-pressed={eqEnabled}
            title={
              iosBackgroundAudio
                ? 'На iPhone эквалайзер отключён для фонового воспроизведения'
                : eqEnabled
                  ? 'Выключить обработку'
                  : 'Включить обработку'
            }
          >
            <span className="eq-switch-track" aria-hidden="true">
              <span />
            </span>
            {eqEnabled ? 'Обработка вкл' : 'Обработка выкл'}
          </button>
          <button
            type="button"
            className="icon-btn modal-close"
            onClick={() => setEqOpen(false)}
            aria-label="Закрыть эквалайзер"
            title="Закрыть"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {iosBackgroundAudio && (
        <div className="eq-ios-note" role="status" data-testid="eq-ios-note">
          <strong>Фоновое воспроизведение включено.</strong> На iPhone эквалайзер недоступен: Web Audio
          приостанавливается при блокировке экрана. Звук идёт напрямую, поэтому продолжает играть в фоне;
          управлять им можно с экрана блокировки.
        </div>
      )}

      <div className="eq-source">
        <span className="eq-source-icon" aria-hidden="true">
          <AudioLines size={18} />
        </span>
        <div className="eq-source-copy">
          <span className="eq-source-label">Источник</span>
          {track ? (
            <span className="eq-source-title" title={`${track.title} — ${track.artist}`}>
              {track.title} <span>· {track.artist}</span>
            </span>
          ) : (
            <span className="eq-source-title eq-source-empty">Трек не выбран — звук появится после запуска</span>
          )}
        </div>
        {quality && quality.badge && (
          <span className={`quality-badge quality-${quality.badgeTone}`}>{quality.badge}</span>
        )}
        {quality && <span className="eq-source-quality">{quality.label}</span>}
      </div>

      <div className="eq-layout">
        <aside className="eq-presets" aria-label="Пресеты эквалайзера">
          <div className={`eq-auto-card ${eqAuto ? 'is-on' : ''}`}>
            <span className="eq-auto-icon" aria-hidden="true">
              <Sparkles size={16} />
            </span>
            <span className="eq-auto-copy">
              <strong>Авто по жанру</strong>
              <small>Лучший пресет для текущего трека</small>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={eqAuto}
              aria-label="Автоматический выбор пресета по жанру"
              className={`eq-switch ${eqAuto ? 'is-on' : ''}`}
              onClick={toggleEqAuto}
              disabled={iosBackgroundAudio}
              title={eqAuto ? 'Выключить авто-режим' : 'Включить авто-режим'}
            >
              <span />
            </button>
          </div>
          <p className="eq-auto-note">
            {eqAuto
              ? track
                ? track.genre
                  ? `Жанр «${track.genre}» → ${autoPreset.name}`
                  : `Жанр не указан → фирменный ${autoPreset.name}`
                : `Нет трека → фирменный ${autoPreset.name}`
              : 'Авто выключено — звучит выбранный вручную пресет.'}
          </p>

          {CATEGORY_ORDER.map((category) => (
            <div className="eq-preset-group" key={category}>
              <span className="eq-group-label">{EQ_CATEGORY_LABELS[category]}</span>
              <div className="eq-preset-list">
                {EQ_PRESETS.filter((preset) => preset.category === category).map((preset) => {
                  const active = eqPresetId === preset.id;
                  const isAutoPick = eqAuto && preset.id === autoPreset.id;
                  return (
                    <button
                      type="button"
                      key={preset.id}
                      className={`eq-preset ${active ? 'is-active' : ''}`}
                      onClick={() => selectEqPreset(preset.id)}
                      disabled={iosBackgroundAudio}
                      aria-pressed={active}
                      title={preset.description}
                    >
                      <span className="eq-preset-name">
                        {preset.name}
                        {isAutoPick && (
                          <span className="eq-preset-auto" title="Лучший пресет для жанра текущего трека">
                            <Sparkles size={10} /> авто
                          </span>
                        )}
                      </span>
                      <span className="eq-preset-style">{preset.style}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <section className="eq-stage" aria-label="Настройка эквалайзера">
          <div className={`eq-curve-wrap ${eqEnabled ? '' : 'is-muted'}`}>
            <EqCurve gains={displayedGains} muted={!eqEnabled} />
            <span className="eq-curve-label eq-curve-label-left">+12 дБ</span>
            <span className="eq-curve-label eq-curve-label-center">0</span>
            <span className="eq-curve-label eq-curve-label-right">−12 дБ</span>
          </div>

          <div className="eq-active">
            <div>
              <span className="eq-active-name">{activeName}</span>
              <p className="eq-active-desc">{activeDescription}</p>
            </div>
            {eqAuto && activePreset && (
              <span className="eq-active-auto">
                <Sparkles size={12} /> лучший для жанра
              </span>
            )}
          </div>

          {!eqEnabled && (
            <div className="eq-off-note" role="status">
              {iosBackgroundAudio
                ? 'На iPhone эквалайзер отключён: звук идёт напрямую, чтобы продолжать играть в фоне и на заблокированном экране.'
                : 'Обработка выключена. Трек звучит напрямую через Web Audio, полосы не влияют на сигнал.'}
            </div>
          )}

          <div className={`eq-bands-area ${eqEnabled ? '' : 'is-dimmed'}`}>
            <div className="eq-scale" aria-hidden="true">
              <span>+12</span>
              <span>+6</span>
              <span>0</span>
              <span>−6</span>
              <span>−12</span>
            </div>
            <div className="eq-bands">
              {EQ_BAND_NAMES.map((name, index) => {
                const value = eqBandGains[index] ?? 0;
                const style = {
                  '--eq-track': sliderGradient(value),
                } as CSSProperties;
                return (
                  <div className="eq-band" key={name}>
                    <span className={`eq-band-value ${Math.abs(value) < 0.05 ? 'is-zero' : ''}`}>
                      {formatDb(value)}
                    </span>
                    <div className="eq-band-slider-wrap">
                      <span className="eq-zero-mark" aria-hidden="true" />
                      <input
                        type="range"
                        className="eq-band-range"
                        min={EQ_MIN_GAIN}
                        max={EQ_MAX_GAIN}
                        step={0.5}
                        value={value}
                        onChange={(event) => setEqBand(index, Number(event.target.value))}
                        disabled={iosBackgroundAudio}
                        style={style}
                        aria-label={name}
                        aria-valuetext={`${formatDb(value)} дБ`}
                      />
                    </div>
                    <span className="eq-band-label">{EQ_LABELS[index]}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="eq-preamp">
            <div className="eq-preamp-head">
              <span className="eq-preamp-label">Предусиление</span>
              <span className="eq-preamp-value">{formatDb(eqPreamp)} дБ</span>
            </div>
            <input
              type="range"
              className="range eq-preamp-range"
              min={EQ_MIN_PREAMP}
              max={EQ_MAX_PREAMP}
              step={0.5}
              value={eqPreamp}
              onChange={(event) => setEqPreamp(Number(event.target.value))}
              disabled={iosBackgroundAudio}
              style={{ '--range-progress': `${preampPercent}%` } as CSSProperties}
              aria-label="Предусиление"
              aria-valuetext={`${formatDb(eqPreamp)} дБ`}
            />
            <span className="eq-preamp-hint">Опустите предусиление, если на бустах слышен перегруз.</span>
          </div>

          <div className="eq-actions">
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={resetEq}
              disabled={iosBackgroundAudio}
            >
              <RefreshCw size={14} />
              Сбросить в Flat
            </button>
            <span className="eq-saved-note">
              <SlidersHorizontal size={13} />
              Настройки сохраняются автоматически
            </span>
          </div>
        </section>
      </div>
    </Modal>
  );
}
