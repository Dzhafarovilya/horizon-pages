import type { CSSProperties } from 'react';
import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useAppStore } from '../store';
import { clamp } from '../lib/format';

export function Transport({ large = false }: { large?: boolean }) {
  const isPlaying = useAppStore((state) => state.isPlaying);
  const shuffle = useAppStore((state) => state.shuffle);
  const repeat = useAppStore((state) => state.repeat);
  const queue = useAppStore((state) => state.queue);
  const queueIndex = useAppStore((state) => state.queueIndex);
  const togglePlay = useAppStore((state) => state.togglePlay);
  const next = useAppStore((state) => state.next);
  const prev = useAppStore((state) => state.prev);
  const toggleShuffle = useAppStore((state) => state.toggleShuffle);
  const cycleRepeat = useAppStore((state) => state.cycleRepeat);

  const canNext = queueIndex < queue.length - 1 || repeat !== 'off';
  const repeatLabel =
    repeat === 'off' ? 'Повтор выключен' : repeat === 'all' ? 'Повтор всей очереди' : 'Повтор одного трека';

  return (
    <div className={`transport ${large ? 'transport-large' : ''}`} role="group" aria-label="Управление воспроизведением">
      <button
        type="button"
        className={`player-icon-btn ctrl-shuffle ${shuffle ? 'is-active' : ''}`}
        onClick={toggleShuffle}
        aria-pressed={shuffle}
        aria-label={shuffle ? 'Перемешивание включено' : 'Перемешивание выключено'}
        title={shuffle ? 'Перемешивание: вкл' : 'Перемешивание: выкл'}
      >
        <Shuffle size={large ? 22 : 18} />
        {shuffle && <span className="active-dot" aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="player-icon-btn ctrl-prev"
        onClick={prev}
        aria-label="Предыдущий трек"
        title="Предыдущий трек"
      >
        <SkipBack size={large ? 30 : 20} fill="currentColor" strokeWidth={1.7} />
      </button>
      <button
        type="button"
        className="transport-play"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Пауза' : 'Играть'}
        title={isPlaying ? 'Пауза' : 'Играть'}
        data-testid={large ? 'np-play-toggle' : 'play-toggle'}
      >
        {isPlaying ? (
          <Pause size={large ? 32 : 20} fill="currentColor" strokeWidth={1.4} />
        ) : (
          <Play size={large ? 32 : 20} fill="currentColor" strokeWidth={1.4} className="play-glyph" />
        )}
      </button>
      <button
        type="button"
        className="player-icon-btn ctrl-next"
        onClick={next}
        disabled={!canNext}
        aria-label="Следующий трек"
        title={canNext ? 'Следующий трек' : 'Конец очереди'}
      >
        <SkipForward size={large ? 30 : 20} fill="currentColor" strokeWidth={1.7} />
      </button>
      <button
        type="button"
        className={`player-icon-btn ctrl-repeat ${repeat !== 'off' ? 'is-active' : ''}`}
        onClick={cycleRepeat}
        aria-label={repeatLabel}
        title={repeatLabel}
      >
        {repeat === 'one' ? <Repeat1 size={large ? 22 : 18} /> : <Repeat size={large ? 22 : 18} />}
        {repeat !== 'off' && <span className="active-dot" aria-hidden="true" />}
      </button>
    </div>
  );
}

interface ProgressSliderProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  className?: string;
}

export function ProgressSlider({ value, max, onChange, ariaLabel, className = '' }: ProgressSliderProps) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const safeValue = clamp(Number.isFinite(value) ? value : 0, 0, safeMax);
  const percent = (safeValue / safeMax) * 100;
  const disabled = !(Number.isFinite(max) && max > 0);
  return (
    <input
      type="range"
      min={0}
      max={safeMax}
      step={0.1}
      value={safeValue}
      onChange={(event) => onChange(Number(event.target.value))}
      className={`range ${className}`}
      style={{ '--range-progress': `${percent}%` } as CSSProperties}
      aria-label={ariaLabel}
      aria-valuetext={`${Math.floor(safeValue / 60)} минут ${Math.floor(safeValue % 60)} секунд`}
      disabled={disabled}
    />
  );
}

export function VolumeControl({ large = false }: { large?: boolean }) {
  const volume = useAppStore((state) => state.volume);
  const muted = useAppStore((state) => state.muted);
  const setVolume = useAppStore((state) => state.setVolume);
  const toggleMute = useAppStore((state) => state.toggleMute);

  const silent = muted || volume === 0;
  const icon = silent ? (
    <VolumeX size={large ? 24 : 19} />
  ) : volume < 0.45 ? (
    <Volume1 size={large ? 24 : 19} />
  ) : (
    <Volume2 size={large ? 24 : 19} />
  );

  return (
    <div className={`volume-control ${large ? 'volume-large' : ''}`}>
      <button
        type="button"
        className="player-icon-btn"
        onClick={toggleMute}
        aria-label={muted ? 'Включить звук' : 'Выключить звук'}
        title={muted ? 'Включить звук' : 'Выключить звук'}
      >
        {icon}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(event) => setVolume(Number(event.target.value))}
        className="range range-volume"
        style={{ '--range-progress': `${volume * 100}%` } as CSSProperties}
        aria-label="Громкость"
      />
    </div>
  );
}
