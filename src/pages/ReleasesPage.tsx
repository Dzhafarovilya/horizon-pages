import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BellRing, RefreshCw, Search } from 'lucide-react';
import { useAppStore } from '../store';
import { Cover } from '../components/Cover';
import { Modal } from '../components/Modal';
import { tracksWord } from '../lib/format';
import {
  buildReleaseFeed,
  cleanReleaseTitle,
  collectTrackArtists,
  dateToMs,
  getReleaseBadges,
  loadReleaseCache,
  MAX_TRACKED_ARTISTS,
  needsAutoRefresh,
  refreshReleases,
  releaseKindLabel,
  saveReleaseCache,
  searchArtistCandidates,
  setManualArtistMatch,
  type ArtistEntry,
  type CatalogArtist,
  type RefreshProgress,
  type ReleaseCache,
  type ReleaseFilter,
  type ReleaseItem,
} from '../lib/releases';

function formatReleaseDate(date: string): string {
  const time = dateToMs(date);
  if (!time) return 'дата не указана';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(time);
}

function formatUpdated(timestamp: number): string {
  if (!timestamp) return 'ещё не обновлялось';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

function artistMatchLabel(entry: ArtistEntry): string {
  if (entry.match) return entry.match.artistName;
  if (entry.error) return 'ошибка проверки';
  return 'не найден';
}

function ArtistMatchModal({
  entry,
  onClose,
  onSelect,
}: {
  entry: ArtistEntry | null;
  onClose: () => void;
  onSelect: (candidate: CatalogArtist) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogArtist[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setQuery(entry.match?.artistName ?? entry.localName);
    setResults([]);
    setError(null);
    setLoading(false);
  }, [entry]);

  useEffect(() => {
    if (!entry) return;
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const found = await searchArtistCandidates(term, controller.signal);
        if (!controller.signal.aborted) setResults(found);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn('Horizon: ошибка поиска исполнителя', err);
        setError('Не удалось выполнить поиск. Проверьте соединение.');
        setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [entry, query]);

  return (
    <Modal open={!!entry} onClose={onClose} size="md" labelledBy="release-match-title" className="release-match-modal">
      <div className="modal-head">
        <div>
          <p className="eyebrow">Сопоставление</p>
          <h2 id="release-match-title" className="modal-title">
            Уточнить исполнителя
          </h2>
        </div>
      </div>
      <p className="modal-lead">
        В медиатеке: <strong>{entry?.localName}</strong>. Найдите этого исполнителя в каталоге Apple Music и
        выберите правильный вариант — релизы подтянутся автоматически.
      </p>
      <label className="release-match-search">
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Имя исполнителя"
          aria-label="Поиск исполнителя в каталоге"
          data-testid="release-match-input"
          data-autofocus
        />
      </label>
      {loading && <p className="release-match-status">Ищем в каталоге…</p>}
      {error && (
        <p className="release-match-status is-error" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
        <p className="release-match-status">Ничего не найдено. Попробуйте другое написание или латиницу.</p>
      )}
      {results.length > 0 && (
        <ul className="release-match-list">
          {results.map((candidate) => (
            <li key={candidate.artistId}>
              <div className="release-match-copy">
                <strong>{candidate.artistName}</strong>
                <span>{candidate.primaryGenreName || 'Музыка'}</span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => onSelect(candidate)}
                data-testid="release-match-select"
              >
                Выбрать
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="modal-foot">
        <span className="privacy-note">Поиск идёт по публичному каталогу Apple Music</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
          Отмена
        </button>
      </div>
    </Modal>
  );
}

export function ReleasesPage() {
  const tracks = useAppStore((state) => state.tracks);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const artists = useMemo(() => collectTrackArtists(tracks), [tracks]);
  const artistsKey = artists.map((artist) => `${artist.key}:${artist.trackCount}`).join('|');
  const artistsRef = useRef(artists);
  artistsRef.current = artists;
  const cacheRef = useRef<ReleaseCache | null>(null);

  const [cache, setCache] = useState<ReleaseCache | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<RefreshProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReleaseFilter>('all');
  const [visibleCount, setVisibleCount] = useState(24);
  const [matcherEntry, setMatcherEntry] = useState<ArtistEntry | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  cacheRef.current = cache;

  const runRefresh = useCallback(async (force: boolean) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    setProgress({ done: 0, total: 0, artist: '' });
    try {
      const previous = loadReleaseCache();
      const next = await refreshReleases(artistsRef.current, previous, {
        force,
        signal: controller.signal,
        onProgress: (value) => setProgress(value),
      });
      if (controller.signal.aborted) return;
      saveReleaseCache(next);
      setCache(next);
      const failed = next.entries.filter((entry) => entry.error).length;
      if (failed > 0) {
        setError(`Не удалось проверить релизы для ${failed} из ${next.entries.length} исполнителей — показываю сохранённые данные.`);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      console.warn('Horizon: не удалось обновить релизы', err);
      setError('Не удалось обновить релизы. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setProgress(null);
      }
    }
  }, []);

  useEffect(() => {
    const cached = loadReleaseCache();
    setCache(cached);
    if (artistsRef.current.length === 0) return;
    if (needsAutoRefresh(cached, artistsRef.current)) {
      void runRefresh(false);
    }
    return () => {
      controllerRef.current?.abort();
    };
  }, [artistsKey, runRefresh]);

  const applyManualMatch = async (entry: ArtistEntry, candidate: CatalogArtist) => {
    setMatcherEntry(null);
    const current = cacheRef.current ?? loadReleaseCache();
    if (!current) return;
    const updated = setManualArtistMatch(current, entry.key, candidate);
    saveReleaseCache(updated);
    setCache(updated);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    setProgress({ done: 0, total: 1, artist: entry.localName });
    try {
      const next = await refreshReleases(artistsRef.current, updated, {
        signal: controller.signal,
        onProgress: (value) => setProgress(value),
      });
      if (controller.signal.aborted) return;
      saveReleaseCache(next);
      setCache(next);
      const failed = next.entries.filter((item) => item.error).length;
      if (failed > 0) setError(`Не удалось проверить релизы для ${failed} из ${next.entries.length} исполнителей.`);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      console.warn('Horizon: не удалось загрузить релизы выбранного исполнителя', err);
      setError('Не удалось загрузить релизы выбранного исполнителя. Попробуйте ещё раз.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setProgress(null);
      }
    }
  };

  const artistKeys = useMemo(() => new Set(artists.map((artist) => artist.key)), [artists]);
  const entries = useMemo(
    () => (cache ? cache.entries.filter((entry) => artistKeys.has(entry.key)) : []),
    [cache, artistKeys],
  );
  const feed = useMemo(() => buildReleaseFeed(entries), [entries]);
  const list = filter === 'new' ? feed.recent : feed.all;
  const shown = list.slice(0, visibleCount);
  const unmatched = entries.filter((entry) => !entry.match);

  const changeFilter = (next: ReleaseFilter) => {
    setFilter(next);
    setVisibleCount(24);
  };

  if (artists.length === 0) {
    return (
      <div className="page releases-page">
        <div className="releases-empty releases-empty-large">
          <span className="releases-empty-icon" aria-hidden="true">
            <BellRing size={28} />
          </span>
          <h1 className="page-title">Релизы</h1>
          <p className="page-lead">
            Здесь появятся новые альбомы и синглы исполнителей из вашей медиатеки. Добавьте музыку — и мы
            найдём артистов в каталоге Apple Music.
          </p>
          <button type="button" className="btn btn-accent btn-large" onClick={() => setAddMusicOpen(true)}>
            Добавить музыку
          </button>
        </div>
      </div>
    );
  }

  const isTruncated = artists.length >= MAX_TRACKED_ARTISTS;

  return (
    <div className="page releases-page">
      <div className="page-heading releases-heading">
        <div>
          <p className="eyebrow">Новинки</p>
          <h1 className="page-title">Релизы</h1>
          <p className="page-lead">
            Новые альбомы, синглы и EP исполнителей из вашей медиатеки. Следим по каталогу Apple Music —
            музыка остаётся на устройстве.
          </p>
        </div>
        <div className="heading-actions">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void runRefresh(true)}
            disabled={loading}
            data-testid="releases-refresh"
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            {loading ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </div>

      {error && (
        <div className="releases-alert" role="alert" data-testid="releases-error">
          {error}
        </div>
      )}

      {loading && progress && (
        <div className="releases-progress" role="status" data-testid="releases-progress">
          <div className="releases-progress-row">
            <RefreshCw size={15} className="spin" aria-hidden="true" />
            <span>
              {progress.artist ? `Проверяем: ${progress.artist}` : 'Проверяем релизы…'}
            </span>
            <span className="releases-progress-count">
              {progress.total > 0 ? `${progress.done} / ${progress.total}` : '…'}
            </span>
          </div>
          <div className="progress-bar" aria-hidden="true">
            <span
              style={{
                width:
                  progress.total > 0
                    ? `${Math.min(100, (progress.done / progress.total) * 100)}%`
                    : '35%',
              }}
            />
          </div>
        </div>
      )}

      <div className="releases-toolbar">
        <div className="releases-tabs" role="tablist" aria-label="Фильтр релизов">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`releases-tab ${filter === 'all' ? 'is-active' : ''}`}
            onClick={() => changeFilter('all')}
            data-testid="releases-filter-all"
          >
            Все релизы <span>{feed.all.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'new'}
            className={`releases-tab ${filter === 'new' ? 'is-active' : ''}`}
            onClick={() => changeFilter('new')}
            data-testid="releases-filter-new"
          >
            Новые за 30 дней <span>{feed.recent.length}</span>
          </button>
        </div>
        <div className="releases-updated">
          {cache?.fetchedAt ? `Обновлено: ${formatUpdated(cache.fetchedAt)}` : loading ? 'Загружаем…' : 'Нет данных'}
        </div>
      </div>

      {feed.recent.length > 0 ? (
        <p className="releases-new-summary" data-testid="releases-new-summary">
          <span className="releases-new-dot" aria-hidden="true" />
          Новых релизов за 30 дней: <strong>{feed.newCount}</strong>
        </p>
      ) : (
        <p className="releases-new-summary is-quiet">
          За последние 30 дней новых релизов нет — ниже последние известные.
        </p>
      )}

      {shown.length === 0 ? (
        <div className="releases-empty">
          <span className="releases-empty-icon" aria-hidden="true">
            <BellRing size={26} />
          </span>
          {loading ? (
            <p>Проверяем каталог…</p>
          ) : filter === 'new' ? (
            <>
              <p>За последние 30 дней новых релизов нет.</p>
              <button type="button" className="btn btn-outline btn-small" onClick={() => changeFilter('all')}>
                Показать все релизы
              </button>
            </>
          ) : (
            <>
              <p>
                {unmatched.length === entries.length
                  ? 'Пока не удалось сопоставить исполнителей с каталогом. Уточните имя в списке ниже.'
                  : 'Релизы не найдены. Попробуйте обновить.'}
              </p>
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => void runRefresh(true)}
                disabled={loading}
              >
                Обновить
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <ul className="releases-grid" aria-label="Релизы исполнителей">
            {shown.map((release) => (
              <ReleaseCard key={release.id} release={release} />
            ))}
          </ul>
          {shown.length < list.length && (
            <div className="releases-more">
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => setVisibleCount((value) => value + 24)}
                data-testid="releases-more"
              >
                Показать ещё · {list.length - shown.length}
              </button>
            </div>
          )}
        </>
      )}

      <details className="releases-artists" open={unmatched.length > 0} data-testid="releases-artists">
        <summary>
          Исполнители <span className="releases-artists-count">{entries.length}</span>
          {unmatched.length > 0 && <span className="releases-artists-warn">не найдено: {unmatched.length}</span>}
        </summary>
        <div className="releases-artist-list">
          {entries.map((entry) => (
            <button
              type="button"
              key={entry.key}
              className={`releases-artist-chip ${entry.match ? '' : 'is-unmatched'}`}
              onClick={() => setMatcherEntry(entry)}
              title="Нажмите, чтобы уточнить исполнителя вручную"
              data-testid={`release-artist-${entry.key}`}
            >
              <span className="releases-artist-local">{entry.localName}</span>
              <small>
                {entry.match ? `→ ${artistMatchLabel(entry)}` : artistMatchLabel(entry)} · {tracksWord(entry.trackCount)}
              </small>
            </button>
          ))}
        </div>
        <p className="releases-artists-hint">
          Нажмите на имя, чтобы найти исполнителя в каталоге вручную. Автоматически выбираются только точные
          совпадения.{isTruncated && ` Показаны ${MAX_TRACKED_ARTISTS} самых представленных в медиатеке исполнителей.`}
        </p>
      </details>

      <p className="releases-source">
        Источник: Apple Music / iTunes Search API (каталог US). Приложение отправляет только имена
        исполнителей; аудиофайлы никуда не загружаются. Ссылки открывают Apple Music.
      </p>

      <ArtistMatchModal
        entry={matcherEntry}
        onClose={() => setMatcherEntry(null)}
        onSelect={(candidate) => {
          if (matcherEntry) void applyManualMatch(matcherEntry, candidate);
        }}
      />
    </div>
  );
}

function ReleaseCard({ release }: { release: ReleaseItem }) {
  const badges = getReleaseBadges(release);
  return (
    <li className="release-card" data-testid="release-card">
      <a
        className="release-link"
        href={release.url || '#'}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${cleanReleaseTitle(release.title)} — ${release.catalogArtist}: открыть в Apple Music`}
        data-testid="release-link"
      >
        <Cover
          src={release.artworkUrl}
          alt={`Обложка релиза «${cleanReleaseTitle(release.title)}»`}
          seed={`${release.catalogArtist}|${release.title}`}
          className="release-cover"
          decorative
          fallbackLabel={release.title}
        />
        <div className="release-copy">
          <div className="release-badges">
            <span className="release-kind">{releaseKindLabel(release.kind)}</span>
            {badges.isNew && <span className="release-new">Новый релиз</span>}
            {badges.isUpcoming && <span className="release-upcoming">Скоро</span>}
          </div>
          <h3 className="release-title">{release.title}</h3>
          <p className="release-artist">{release.catalogArtist}</p>
          <p className="release-date">{formatReleaseDate(release.releaseDate)}</p>
        </div>
        <span className="release-open-icon" aria-hidden="true">
          <ArrowUpRight size={18} />
        </span>
      </a>
    </li>
  );
}
