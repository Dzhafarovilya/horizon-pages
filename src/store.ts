import { create } from 'zustand';
import type {
  ConfirmState,
  ContextMenuState,
  ImportProgress,
  Playlist,
  PlaylistModalState,
  RepeatMode,
  SourceInfo,
  SourceRecord,
  ToastItem,
  ToastTone,
  Track,
  TrackSort,
} from './types';
import { revokeIfBlob } from './lib/cover';
import { clamp, hashString, ruPlural, shuffleArray, tracksWord, uid } from './lib/format';
import {
  deleteCachedTracks,
  deleteCustomCovers,
  deleteSourceRecord,
  getCachedTracksBySource,
  getCustomCovers,
  getSources,
  pruneCachedTracks,
  putCustomCover,
  putSource,
} from './lib/db';
import { collectDrop } from './lib/drop';
import {
  BROWSER_LIBRARY_DIR_NAME,
  copyIncomingFilesToBrowserLibrary,
  getBrowserLibraryHandle,
  isBrowserLibrarySupported,
  removeBrowserLibrary,
} from './lib/browser-library';
import {
  queryHandlePermission,
  relativePathForFile,
  requestHandlePermission,
  scanDirectoryHandle,
  scanIncomingFiles,
  type IncomingFile,
  type ScanResult,
} from './lib/importer';
import { isAudioFileName } from './lib/metadata';
import { navigate, parseRoute } from './lib/router';
import { albumGroupKey, sortTracks } from './lib/collections';
import {
  AUTO_FALLBACK_PRESET_ID,
  EQ_PRESET_BY_ID,
  clampEqGain,
  clampEqPreamp,
  eqBandsEqual,
  getEqPreset,
  getPresetForGenre,
  normalizeEqBands,
} from './lib/equalizer';
import { ensureAudioGraph, resumeAudioGraph, updateAudioGraph } from './lib/audio-graph';
import { configureIOSAudioSession, isIOSDevice } from './lib/platform';

const PREFS_KEY = 'horizon:prefs:v1';
const LEGACY_PREFS_KEYS = ['fearless:prefs:v1', 'volna:prefs:v1'];
const audio = new Audio();
audio.preload = 'metadata';
// See lib/platform.ts: Web Audio is suspended by iOS in the background, while
// a direct <audio> element can keep playing on the lock screen.
const IOS_BACKGROUND_AUDIO = isIOSDevice();

let loadedTrackId: string | null = null;
let loadedTrackUrl: string | null = null;
let lastErrorToastAt = 0;
let lastPositionStateAt = 0;
let initPromise: Promise<void> | null = null;

const customCoverBlobs = new Map<string, Blob>();
const customCoverUrls = new Map<string, string>();
let customCoversLoad: Promise<void> | null = null;

function ensureCustomCoversLoaded(): Promise<void> {
  if (!customCoversLoad) {
    customCoversLoad = getCustomCovers()
      .then((covers) => {
        for (const [id, blob] of covers) customCoverBlobs.set(id, blob);
      })
      .catch(() => undefined);
  }
  return customCoversLoad;
}

/**
 * Overlays user-supplied covers on freshly scanned/reused tracks. The embedded
 * cover URL is kept aside in `baseCoverUrl` so it can be restored later.
 */
function applyCustomCoverOverrides(tracks: Track[]): Track[] {
  if (customCoverBlobs.size === 0) return tracks;
  let changed = false;
  const withCovers = tracks.map((track) => {
    const blob = customCoverBlobs.get(track.id);
    if (!blob) return track;
    let url = customCoverUrls.get(track.id);
    if (!url) {
      url = URL.createObjectURL(blob);
      customCoverUrls.set(track.id, url);
    }
    if (track.coverUrl === url && track.customCover) return track;
    changed = true;
    return {
      ...track,
      baseCoverUrl: track.customCover ? track.baseCoverUrl : track.coverUrl,
      coverUrl: url,
      customCover: true,
    };
  });
  return changed ? withCovers : tracks;
}

interface PersistedPrefs {
  likedIds: string[];
  playlists: Playlist[];
  librarySort: TrackSort;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  queue: string[];
  baseQueue: string[];
  queueIndex: number;
  currentTrackId: string | null;
  eqEnabled: boolean;
  eqAuto: boolean;
  eqPresetId: string;
  eqBandGains: number[];
  eqPreamp: number;
}

const SORT_VALUES: TrackSort[] = ['added', 'title', 'artist', 'album', 'duration'];
const REPEAT_VALUES: RepeatMode[] = ['off', 'all', 'one'];

function defaultPrefs(): PersistedPrefs {
  const signature = getEqPreset(AUTO_FALLBACK_PRESET_ID);
  return {
    likedIds: [],
    playlists: [],
    librarySort: 'added',
    volume: 0.72,
    muted: false,
    shuffle: false,
    repeat: 'off',
    queue: [],
    baseQueue: [],
    queueIndex: -1,
    currentTrackId: null,
    eqEnabled: true,
    eqAuto: true,
    eqPresetId: signature.id,
    eqBandGains: [...signature.bands],
    eqPreamp: signature.preamp,
  };
}

function sanitizePlaylists(input: unknown): Playlist[] {
  if (!Array.isArray(input)) return [];
  const result: Playlist[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<Playlist>;
    if (typeof raw.id !== 'string' || typeof raw.name !== 'string') continue;
    const trackIds = Array.isArray(raw.trackIds)
      ? raw.trackIds.filter((id): id is string => typeof id === 'string')
      : [];
    result.push({
      id: raw.id,
      name: raw.name,
      description: typeof raw.description === 'string' ? raw.description : '',
      trackIds,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    });
  }
  return result;
}

function loadPrefs(): PersistedPrefs {
  const defaults = defaultPrefs();
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const currentRaw = localStorage.getItem(PREFS_KEY);
    const legacyRaw = LEGACY_PREFS_KEYS.map((key) => localStorage.getItem(key)).find((value): value is string => !!value) ?? null;
    const raw = currentRaw ?? legacyRaw;
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
    const volume = typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? clamp(parsed.volume, 0, 1) : defaults.volume;
    const storedPresetId = parsed.eqPresetId === 'fearless' ? 'horizon' : parsed.eqPresetId;
    const presetIsKnown =
      typeof storedPresetId === 'string' &&
      (storedPresetId === 'custom' || EQ_PRESET_BY_ID.has(storedPresetId));
    const eqPresetId = presetIsKnown && storedPresetId ? storedPresetId : defaults.eqPresetId;
    const baseBands =
      eqPresetId === 'custom'
        ? defaults.eqBandGains
        : getEqPreset(eqPresetId).bands;
    const eqPreamp =
      typeof parsed.eqPreamp === 'number' && Number.isFinite(parsed.eqPreamp)
        ? clampEqPreamp(parsed.eqPreamp)
        : defaults.eqPreamp;
    const result: PersistedPrefs = {
      likedIds: Array.isArray(parsed.likedIds)
        ? parsed.likedIds.filter((id): id is string => typeof id === 'string')
        : defaults.likedIds,
      playlists: sanitizePlaylists(parsed.playlists),
      librarySort: SORT_VALUES.includes(parsed.librarySort as TrackSort)
        ? (parsed.librarySort as TrackSort)
        : defaults.librarySort,
      volume,
      muted: parsed.muted === true,
      shuffle: parsed.shuffle === true,
      repeat: REPEAT_VALUES.includes(parsed.repeat as RepeatMode)
        ? (parsed.repeat as RepeatMode)
        : defaults.repeat,
      queue: Array.isArray(parsed.queue)
        ? parsed.queue.filter((id): id is string => typeof id === 'string')
        : [],
      baseQueue: Array.isArray(parsed.baseQueue)
        ? parsed.baseQueue.filter((id): id is string => typeof id === 'string')
        : [],
      queueIndex: typeof parsed.queueIndex === 'number' && Number.isFinite(parsed.queueIndex) ? parsed.queueIndex : -1,
      currentTrackId: typeof parsed.currentTrackId === 'string' ? parsed.currentTrackId : null,
      eqEnabled: parsed.eqEnabled !== false,
      eqAuto: parsed.eqAuto !== false,
      eqPresetId,
      eqBandGains: normalizeEqBands(parsed.eqBandGains, baseBands),
      eqPreamp,
    };
    if (!currentRaw) {
      // First launch after a rebrand: migrate legacy Volna/Fearless preferences to the new key.
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(result));
      } catch {
        // ignore — prefs will be written on the next state change
      }
    }
    return result;
  } catch {
    return defaults;
  }
}

const initialPrefs = loadPrefs();

export interface AppState extends PersistedPrefs {
  tracks: Track[];
  sources: SourceInfo[];
  hydrated: boolean;
  libraryLoading: boolean;
  importProgress: ImportProgress | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  searchQuery: string;
  addMusicOpen: boolean;
  sidebarOpen: boolean;
  queueOpen: boolean;
  nowPlayingOpen: boolean;
  eqOpen: boolean;
  coverEditorTrackId: string | null;
  playlistModal: PlaylistModalState | null;
  playlistPicker: string | null;
  confirm: ConfirmState | null;
  contextMenu: ContextMenuState | null;
  toasts: ToastItem[];
  dragActive: boolean;

  init: () => Promise<void>;
  toast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
  setSearchQuery: (query: string) => void;
  setLibrarySort: (sort: TrackSort) => void;
  setAddMusicOpen: (open: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setEqOpen: (open: boolean) => void;
  openCoverEditor: (trackId: string) => void;
  closeCoverEditor: () => void;
  saveTrackCover: (trackId: string, blob: Blob, applyAlbum: boolean) => Promise<boolean>;
  removeTrackCover: (trackId: string) => Promise<void>;
  setDragActive: (active: boolean) => void;
  openPlaylistModal: (state: PlaylistModalState) => void;
  closePlaylistModal: () => void;
  openPlaylistPicker: (trackId: string) => void;
  closePlaylistPicker: () => void;
  askConfirm: (state: ConfirmState) => void;
  closeConfirm: () => void;
  openContextMenu: (state: ContextMenuState) => void;
  closeContextMenu: () => void;
  handleEscape: () => void;

  importDirectoryPicker: () => Promise<void>;
  triggerFolderFallback: () => void;
  triggerFilesPicker: () => void;
  triggerBrowserFilesPicker: () => void;
  addDirectoryHandle: (handle: FileSystemDirectoryHandle, options?: { browser?: boolean }) => Promise<void>;
  saveFilesToBrowser: (files: IncomingFile[]) => Promise<void>;
  importIncomingFiles: (files: IncomingFile[]) => Promise<void>;
  handleDrop: (dataTransfer: DataTransfer) => Promise<void>;
  reconnectSources: (ids?: string[]) => Promise<void>;
  rescanLibrary: () => Promise<void>;
  requestRemoveSource: (sourceId: string) => void;
  removeSource: (sourceId: string) => Promise<void>;
  requestRemoveSessionTracks: () => void;
  removeSessionTrack: (trackId: string) => void;

  createPlaylist: (input: { name: string; description: string; addTrackId?: string }) => string | null;
  updatePlaylist: (id: string, input: { name: string; description: string }) => void;
  requestDeletePlaylist: (playlistId: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addToPlaylist: (playlistId: string, trackId: string) => boolean;
  removeFromPlaylist: (playlistId: string, trackId: string) => void;
  toggleLike: (trackId: string) => void;

  playTrack: (trackId: string, contextIds?: string[]) => void;
  playContext: (contextIds: string[], startTrackId?: string) => void;
  shufflePlay: (contextIds: string[]) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seekTo: (seconds: number) => void;
  seekBy: (delta: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (trackId: string) => void;
  playNext: (trackId: string) => void;
  jumpToQueueIndex: (index: number) => void;
  removeFromQueue: (index: number) => void;
  clearUpcoming: () => void;
  handleEnded: () => void;

  toggleEqEnabled: () => void;
  toggleEqAuto: () => void;
  selectEqPreset: (id: string) => void;
  setEqBand: (index: number, value: number) => void;
  setEqPreamp: (value: number) => void;
  resetEq: () => void;
}

function updateMediaSession(track: Track): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: track.coverUrl
          ? [{ src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    }
  } catch {
    // Media Session is an enhancement only.
  }
}

function updateMediaPosition(force = false): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const session = navigator.mediaSession;
  if (typeof session.setPositionState !== 'function') return;
  if (!loadedTrackId || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
  const now = Date.now();
  if (!force && now - lastPositionStateAt < 900) return;
  lastPositionStateAt = now;
  try {
    session.setPositionState({
      duration: audio.duration,
      playbackRate: audio.playbackRate || 1,
      position: Math.max(0, Math.min(audio.currentTime, audio.duration)),
    });
  } catch {
    // Position state is an optional enhancement.
  }
}

function reportPlaybackError(trackTitle: string | undefined, tone: ToastTone = 'error'): void {
  const now = Date.now();
  if (now - lastErrorToastAt < 1800) return;
  lastErrorToastAt = now;
  useAppStore.getState().toast(
    `Не удалось воспроизвести «${trackTitle ?? 'трек'}». Возможно, формат не поддерживается браузером.`,
    tone,
  );
}

export const useAppStore = create<AppState>((set, get) => {
  const setImportProgress = (progress: ImportProgress | null): void => {
    set({ importProgress: progress });
  };

  const applyEqToGraph = (bands: number[], preamp: number, enabled: boolean, ensure = false): void => {
    if (IOS_BACKGROUND_AUDIO) return;
    if (ensure) {
      if (!ensureAudioGraph(audio)) return;
      resumeAudioGraph();
    }
    updateAudioGraph(bands, preamp, enabled);
  };

  const playableIds = (ids: string[]): string[] => {
    const known = new Set(get().tracks.map((track) => track.id));
    const seen = new Set<string>();
    const result: string[] = [];
    for (const id of ids) {
      if (known.has(id) && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
    return result;
  };

  const currentTrack = (): Track | undefined => {
    const id = get().currentTrackId;
    return id ? get().tracks.find((track) => track.id === id) : undefined;
  };

  const attemptPlay = (): void => {
    const track = currentTrack();
    try {
      if (audio.ended) audio.currentTime = 0;
      configureIOSAudioSession();
      if (!IOS_BACKGROUND_AUDIO) {
        if (ensureAudioGraph(audio)) {
          resumeAudioGraph();
          const state = get();
          updateAudioGraph(state.eqBandGains, state.eqPreamp, state.eqEnabled);
        }
      }
      const result = audio.play();
      if (result && typeof result.catch === 'function') {
        result.catch((error: DOMException) => {
          if (error?.name === 'AbortError') return;
          set({ isPlaying: false });
          if (error?.name === 'NotAllowedError') {
            get().toast('Браузер не разрешил воспроизведение. Нажмите Play ещё раз.', 'error');
          } else {
            reportPlaybackError(track?.title);
          }
        });
      }
    } catch {
      set({ isPlaying: false });
      reportPlaybackError(track?.title);
    }
  };

  const loadTrack = (trackId: string, autoplay: boolean): boolean => {
    const track = get().tracks.find((item) => item.id === trackId);
    if (!track) return false;
    const same = loadedTrackId === track.id && loadedTrackUrl === track.audioUrl;
    if (!same) {
      loadedTrackId = track.id;
      loadedTrackUrl = track.audioUrl;
      try {
        audio.src = track.audioUrl;
        audio.load();
      } catch {
        reportPlaybackError(track.title);
      }
      updateMediaSession(track);
      set({
        currentTrackId: track.id,
        currentTime: 0,
        duration: track.duration || 0,
        isPlaying: autoplay,
      });
    } else if (get().currentTrackId !== track.id) {
      set({ currentTrackId: track.id, currentTime: 0, duration: track.duration || 0 });
    }
    // The auto mode always picks the best curated preset for the current genre.
    const eqState = get();
    if (eqState.eqAuto) {
      const preset = getPresetForGenre(track.genre);
      if (
        eqState.eqPresetId !== preset.id ||
        !eqBandsEqual(eqState.eqBandGains, preset.bands) ||
        eqState.eqPreamp !== preset.preamp
      ) {
        set({
          eqPresetId: preset.id,
          eqBandGains: [...preset.bands],
          eqPreamp: preset.preamp,
        });
        updateAudioGraph(preset.bands, preset.preamp, eqState.eqEnabled);
      }
    }
    if (autoplay) {
      set({ isPlaying: true });
      attemptPlay();
    } else {
      set({ isPlaying: false });
    }
    return true;
  };

  const stopAudio = (): void => {
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch {
      // ignore
    }
    loadedTrackId = null;
    loadedTrackUrl = null;
  };

  const applyTracks = (rawNextTracks: Track[], _options: { skipReconcile?: boolean } = {}): void => {
    const s = get();
    const oldTracks = s.tracks;
    const nextTracks = applyCustomCoverOverrides(rawNextTracks);
    const byId = new Map(nextTracks.map((track) => [track.id, track]));
    const allSorted = sortTracks(nextTracks, 'added').map((track) => track.id);
    let currentTrackId = s.currentTrackId;
    let queue = s.queue.filter((id) => byId.has(id));
    let baseQueue = s.baseQueue.filter((id) => byId.has(id));
    let queueIndex = currentTrackId ? queue.indexOf(currentTrackId) : -1;
    let isPlaying = s.isPlaying;
    let currentTime = s.currentTime;

    const finish = (
      state: Partial<AppState>,
      newCurrent: Track | undefined,
      shouldLoad: boolean,
      shouldAutoplay: boolean,
    ): void => {
      set({ tracks: nextTracks, ...state });
      if (shouldLoad && newCurrent) {
        loadTrack(newCurrent.id, shouldAutoplay);
      }
      const inUse = new Set<string>();
      for (const track of nextTracks) {
        if (track.audioUrl) inUse.add(track.audioUrl);
        if (track.coverUrl) inUse.add(track.coverUrl);
        if (track.baseCoverUrl) inUse.add(track.baseCoverUrl);
      }
      for (const oldTrack of oldTracks) {
        if (oldTrack.audioUrl && !inUse.has(oldTrack.audioUrl)) revokeIfBlob(oldTrack.audioUrl);
        if (oldTrack.coverUrl && !inUse.has(oldTrack.coverUrl)) revokeIfBlob(oldTrack.coverUrl);
        if (oldTrack.baseCoverUrl && !inUse.has(oldTrack.baseCoverUrl)) revokeIfBlob(oldTrack.baseCoverUrl);
        if (!byId.has(oldTrack.id)) {
          const customUrl = customCoverUrls.get(oldTrack.id);
          if (customUrl && (customUrl === oldTrack.coverUrl || customUrl === oldTrack.baseCoverUrl)) {
            customCoverUrls.delete(oldTrack.id);
          }
        }
      }
    };

    if (!currentTrackId || !byId.has(currentTrackId)) {
      if (nextTracks.length === 0) {
        stopAudio();
        finish(
          {
            currentTrackId: null,
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            queue: [],
            baseQueue: [],
            queueIndex: -1,
            nowPlayingOpen: false,
            queueOpen: false,
          },
          undefined,
          false,
          false,
        );
        return;
      }
      const nextCurrentId =
        queue.find((id) => byId.has(id)) ?? allSorted[0] ?? nextTracks[0].id;
      const nextCurrent = byId.get(nextCurrentId);
      if (s.shuffle && nextTracks.length > 1) {
        queue = [nextCurrentId, ...shuffleArray(allSorted.filter((id) => id !== nextCurrentId))];
        baseQueue = [...allSorted];
        queueIndex = 0;
      } else {
        queue = [...allSorted];
        baseQueue = [...allSorted];
        queueIndex = queue.indexOf(nextCurrentId);
      }
      stopAudio();
      finish(
        {
          currentTrackId: nextCurrentId,
          queue,
          baseQueue,
          queueIndex,
          isPlaying: false,
          currentTime: 0,
          duration: nextCurrent?.duration ?? 0,
        },
        nextCurrent,
        true,
        false,
      );
      return;
    }

    if (baseQueue.length === 0) baseQueue = [...allSorted];
    if (!baseQueue.includes(currentTrackId)) baseQueue = [currentTrackId, ...baseQueue];

    if (queueIndex === -1) {
      if (s.shuffle) {
        queue = [currentTrackId, ...shuffleArray(allSorted.filter((id) => id !== currentTrackId))];
        baseQueue = allSorted.includes(currentTrackId) ? [...allSorted] : [currentTrackId, ...allSorted];
        queueIndex = 0;
      } else {
        baseQueue = allSorted.includes(currentTrackId) ? [...allSorted] : [currentTrackId, ...allSorted];
        queue = [...baseQueue];
        queueIndex = queue.indexOf(currentTrackId);
      }
    }

    const newCurrent = byId.get(currentTrackId)!;
    const urlChanged = loadedTrackId !== currentTrackId || loadedTrackUrl !== newCurrent.audioUrl;
    const shouldAutoplay = urlChanged ? isPlaying : false;
    if (urlChanged && !isPlaying) {
      currentTime = 0;
    }
    finish(
      {
        currentTrackId,
        queue,
        baseQueue,
        queueIndex,
        duration: newCurrent.duration || s.duration || 0,
        currentTime: urlChanged ? currentTime : s.currentTime,
      },
      newCurrent,
      urlChanged,
      shouldAutoplay,
    );
  };

  const withSourceRecord = (record: SourceRecord): SourceInfo => ({
    id: record.id,
    name: record.name,
    addedAt: record.addedAt,
    trackCount: get().tracks.filter((track) => track.sourceId === record.id).length,
    needsPermission: false,
    browser: record.storage === 'browser',
  });

  /**
   * Safari may refuse to structured-clone an OPFS FileSystemDirectoryHandle
   * into IndexedDB (DataCloneError). The browser library is always stored in a
   * fixed OPFS directory name, so we can re-open it on every launch and don't
   * depend on the handle surviving in IndexedDB.
   */
  const loadSourceRecords = async (): Promise<SourceRecord[]> => {
    let records = await getSources();
    if (!isBrowserLibrarySupported()) return records;
    let browserHandle: FileSystemDirectoryHandle | null = null;
    try {
      browserHandle = await getBrowserLibraryHandle(false);
    } catch {
      browserHandle = null;
    }
    if (!browserHandle) {
      return records.filter(
        (record) => record.storage !== 'browser' && record.name !== BROWSER_LIBRARY_DIR_NAME,
      );
    }
    const existing = records.find(
      (record) => record.storage === 'browser' || record.name === BROWSER_LIBRARY_DIR_NAME,
    );
    const current = get().sources.find((source) => source.browser);
    const browserRecord: SourceRecord = {
      id: existing?.id ?? current?.id ?? `src_${hashString(BROWSER_LIBRARY_DIR_NAME)}`,
      name: BROWSER_LIBRARY_DIR_NAME,
      kind: 'directory',
      handle: browserHandle,
      addedAt: existing?.addedAt ?? current?.addedAt ?? Date.now(),
      storage: 'browser',
    };
    records = [
      ...records.filter(
        (record) =>
          record !== existing && record.storage !== 'browser' && record.name !== BROWSER_LIBRARY_DIR_NAME,
      ),
      browserRecord,
    ];
    try {
      await putSource(browserRecord);
    } catch {
      // Safari: handle not cloneable to IndexedDB — re-opened by name next time.
    }
    return records;
  };

  const refreshSourceRecords = async (
    records: SourceRecord[],
    mode: 'add' | 'connect' | 'rescan',
  ): Promise<void> => {
    if (records.length === 0) {
      if (mode === 'rescan') get().toast('Нет подключённых папок', 'info');
      return;
    }
    set({ libraryLoading: true });
    const pending = new Set(
      get()
        .sources.filter((source) => source.needsPermission)
        .map((source) => source.id),
    );
    let merged = [...get().tracks];
    const wasEmpty = merged.length === 0;
    let grantedAny = false;
    let errors = 0;
    let loadedCount = 0;

    for (const record of records) {
      if (!get().sources.some((source) => source.id === record.id)) {
        set({ sources: [...get().sources, withSourceRecord(record)] });
      }
      let granted = false;
      try {
        granted = (await queryHandlePermission(record.handle)) === 'granted';
        if (!granted) {
          granted = (await requestHandlePermission(record.handle)) === 'granted';
        }
      } catch {
        granted = false;
      }
      if (!granted) {
        pending.add(record.id);
        set({
          sources: get().sources.map((source) =>
            source.id === record.id ? { ...source, needsPermission: true } : source,
          ),
        });
        continue;
      }
      pending.delete(record.id);
      set({
        sources: get().sources.map((source) =>
          source.id === record.id ? { ...source, needsPermission: false } : source,
        ),
      });
      grantedAny = true;
      const label =
        mode === 'add'
          ? `Сканируем «${record.name}»`
          : mode === 'rescan'
            ? `Обновляем «${record.name}»`
            : `Подключаем «${record.name}»`;
      setImportProgress({ label, done: 0, total: 0 });
      try {
        const result = await scanDirectoryHandle(
          record.id,
          record.handle,
          new Map(merged.map((track) => [track.id, track])),
          {
            onProgress: (done, total) => setImportProgress({ label, done, total }),
          },
        );
        merged = [...merged.filter((track) => track.sourceId !== record.id), ...result.tracks];
        applyTracks(merged);
        errors += result.errors;
        loadedCount += result.tracks.length;
      } catch (error) {
        console.error('Horizon: ошибка сканирования папки', error);
        errors += 1;
        const denied =
          error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
        if (denied) pending.add(record.id);
      }
    }

    const refreshedSources = get().sources.map((source) => ({
      ...source,
      trackCount: get().tracks.filter((track) => track.sourceId === source.id).length,
      needsPermission: pending.has(source.id),
    }));
    set({
      libraryLoading: false,
      importProgress: null,
      sources: refreshedSources,
    });

    if (mode === 'add') {
      const name = records.length === 1 ? records[0].name : 'выбранных папок';
      if (grantedAny && loadedCount > 0) {
        if (errors > 0) {
          get().toast(
            `Добавлено: ${tracksWord(loadedCount)} из «${name}». Не удалось прочитать ${errors} ${ruPlural(errors, 'файл', 'файла', 'файлов')}.`,
            'info',
          );
        } else {
          get().toast(`Добавлено: ${tracksWord(loadedCount)} из «${name}»`, 'success');
        }
        if (wasEmpty) navigate('/library/tracks');
      } else if (grantedAny) {
        get().toast(`В папке «${name}» не нашлось аудиофайлов`, 'info');
      } else {
        get().toast(`Нужен доступ к папке «${name}», чтобы добавить треки`, 'info');
      }
    } else if (mode === 'connect') {
      if (grantedAny) {
        if (errors > 0) {
          get().toast(`Доступ восстановлен, но ${errors} ${ruPlural(errors, 'файл', 'файла', 'файлов')} не удалось прочитать`, 'error');
        } else {
          get().toast('Доступ восстановлен — музыка снова в медиатеке', 'success');
        }
      } else {
        get().toast('Доступ не предоставлен. Нажмите «Подключить» ещё раз.', 'info');
      }
    } else if (mode === 'rescan') {
      if (!grantedAny) {
        get().toast('Доступ к папкам не предоставлен', 'info');
      } else if (errors > 0) {
        get().toast(`Библиотека обновлена, но ${errors} ${ruPlural(errors, 'файл', 'файла', 'файлов')} не удалось прочитать`, 'error');
      } else {
        get().toast('Библиотека обновлена', 'success');
      }
    }
  };

  const findMatchingRecord = async (
    handle: FileSystemDirectoryHandle,
    records: SourceRecord[],
  ): Promise<SourceRecord | undefined> => {
    for (const record of records) {
      try {
        const comparable = handle as FileSystemDirectoryHandle & {
          isSameEntry?: (other: FileSystemHandle) => Promise<boolean>;
        };
        if (typeof comparable.isSameEntry === 'function') {
          if (await comparable.isSameEntry(record.handle)) return record;
        } else if (record.name === handle.name) {
          return record;
        }
      } catch {
        // isSameEntry can reject for a stale handle; keep looking.
      }
    }
    return undefined;
  };

  const scanIncoming = async (incoming: IncomingFile[]): Promise<void> => {
    const filtered = incoming.filter(({ file, relativePath }) => isAudioFileName(relativePath || file.name));
    if (filtered.length === 0) {
      get().toast('Среди выбранных файлов нет поддерживаемых аудиоформатов', 'info');
      return;
    }
    if (get().importProgress || get().libraryLoading) {
      get().toast('Дождитесь окончания сканирования — затем добавьте файлы ещё раз', 'info');
      return;
    }
    const wasEmpty = get().tracks.length === 0;
    const label = 'Читаем выбранные файлы';
    setImportProgress({ label, done: 0, total: filtered.length });
    try {
      const result: ScanResult = await scanIncomingFiles(
        filtered,
        new Map(get().tracks.map((track) => [track.id, track])),
        { onProgress: (done, total) => setImportProgress({ label, done, total }) },
      );
      const byId = new Map(get().tracks.map((track) => [track.id, track]));
      for (const track of result.tracks) byId.set(track.id, track);
      applyTracks([...byId.values()]);
      set({ importProgress: null });
      if (result.tracks.length === 0) {
        get().toast('Не удалось прочитать выбранные файлы', 'error');
      } else {
        if (result.errors > 0) {
          get().toast(
            `Добавлено: ${tracksWord(result.tracks.length)}. Не удалось прочитать ${result.errors} ${ruPlural(result.errors, 'файл', 'файла', 'файлов')}.`,
            'info',
          );
        } else {
          get().toast(`Добавлено: ${tracksWord(result.tracks.length)}`, 'success');
        }
        if (wasEmpty) navigate('/library/tracks');
      }
    } catch (error) {
      console.error('Horizon: ошибка импорта файлов', error);
      set({ importProgress: null });
      get().toast('Не удалось добавить выбранные файлы', 'error');
    }
  };

  return {
    ...initialPrefs,
    tracks: [],
    sources: [],
    hydrated: false,
    libraryLoading: false,
    importProgress: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    searchQuery: '',
    addMusicOpen: false,
    sidebarOpen: false,
    queueOpen: false,
    nowPlayingOpen: false,
    eqOpen: false,
    coverEditorTrackId: null,
    playlistModal: null,
    playlistPicker: null,
    confirm: null,
    contextMenu: null,
    toasts: [],
    dragActive: false,

    init: async () => {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        set({ libraryLoading: true });
        configureIOSAudioSession();
        await ensureCustomCoversLoaded();
        audio.volume = get().volume;
        audio.muted = get().muted;
        let merged: Track[] = [];
        let records: SourceRecord[] = [];
        const pending = new Set<string>();
        let errors = 0;
        try {
          records = await loadSourceRecords();
          const initialSources = records.map<SourceInfo>((record) => ({
            id: record.id,
            name: record.name,
            addedAt: record.addedAt,
            trackCount: 0,
            needsPermission: false,
            browser: record.storage === 'browser',
          }));
          set({ sources: initialSources });

          for (const record of records) {
            let permission: PermissionState = 'prompt';
            try {
              permission = await queryHandlePermission(record.handle);
            } catch {
              permission = 'prompt';
            }
            if (permission !== 'granted') {
              pending.add(record.id);
              continue;
            }
            const label = `Загружаем «${record.name}»`;
            setImportProgress({ label, done: 0, total: 0 });
            try {
              const result = await scanDirectoryHandle(
                record.id,
                record.handle,
                new Map(merged.map((track) => [track.id, track])),
                { onProgress: (done, total) => setImportProgress({ label, done, total }) },
              );
              merged = [...merged.filter((track) => track.sourceId !== record.id), ...result.tracks];
              errors += result.errors;
            } catch (error) {
              console.error('Horizon: не удалось загрузить папку', record.name, error);
              pending.add(record.id);
              errors += 1;
            }
          }

          setImportProgress(null);
          set({
            sources: records.map((record) => ({
              ...withSourceRecord(record),
              trackCount: merged.filter((track) => track.sourceId === record.id).length,
              needsPermission: pending.has(record.id),
            })),
          });
          applyTracks(merged);
          if (errors > 0) {
            get().toast(`Не удалось прочитать ${errors} ${ruPlural(errors, 'файл', 'файла', 'файлов')}`, 'error');
          }
        } catch (error) {
          console.error('Horizon: ошибка инициализации', error);
          set({ libraryLoading: false, importProgress: null });
        } finally {
          set({ libraryLoading: false, hydrated: true });
        }
      })();
      return initPromise;
    },

    toast: (message, tone = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 10000);
      set({ toasts: [...get().toasts.slice(-3), { id, message, tone }] });
      window.setTimeout(() => {
        set({ toasts: get().toasts.filter((item) => item.id !== id) });
      }, 3600);
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((item) => item.id !== id) }),
    setSearchQuery: (query) => {
      set({ searchQuery: query });
      if (query.trim() && parseRoute(window.location.hash).name !== 'search') {
        navigate('/search');
      }
    },
    setLibrarySort: (sort) => set({ librarySort: sort }),
    setAddMusicOpen: (open) => set({ addMusicOpen: open, sidebarOpen: false }),
    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    setQueueOpen: (open) => set({ queueOpen: open }),
    setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
    setEqOpen: (open) => set({ eqOpen: open }),
    openCoverEditor: (trackId) => set({ coverEditorTrackId: trackId, contextMenu: null }),
    closeCoverEditor: () => set({ coverEditorTrackId: null }),
    saveTrackCover: async (trackId, blob, applyAlbum) => {
      await ensureCustomCoversLoaded();
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return false;
      const targets = applyAlbum
        ? get()
            .tracks.filter((item) => albumGroupKey(item) === albumGroupKey(track))
            .map((item) => item.id)
        : [trackId];
      try {
        await Promise.all(targets.map((id) => putCustomCover(id, blob)));
      } catch (error) {
        console.error('Horizon: не удалось сохранить пользовательскую обложку', error);
        get().toast('Не удалось сохранить обложку в браузере', 'error');
        return false;
      }
      for (const id of targets) {
        customCoverBlobs.set(id, blob);
        customCoverUrls.set(id, URL.createObjectURL(blob));
      }
      applyTracks(get().tracks);
      const updated = get().tracks.find((item) => item.id === get().currentTrackId);
      if (updated) updateMediaSession(updated);
      get().toast(
        targets.length > 1
          ? `Обложка применена к ${targets.length} ${ruPlural(targets.length, 'треку', 'трекам', 'трекам')}`
          : 'Обложка обновлена',
        'success',
      );
      return true;
    },
    removeTrackCover: async (trackId) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track || !track.customCover) return;
      customCoverBlobs.delete(trackId);
      customCoverUrls.delete(trackId);
      try {
        await deleteCustomCovers([trackId]);
      } catch (error) {
        console.warn('Horizon: не удалось удалить пользовательскую обложку', error);
      }
      applyTracks(
        get().tracks.map((item) =>
          item.id === trackId
            ? { ...item, coverUrl: item.baseCoverUrl, baseCoverUrl: undefined, customCover: false }
            : item,
        ),
      );
      const updated = get().tracks.find((item) => item.id === get().currentTrackId);
      if (updated) updateMediaSession(updated);
      get().toast(track.baseCoverUrl ? 'Возвращена исходная обложка' : 'Обложка убрана', 'info');
    },
    setDragActive: (active) => set({ dragActive: active }),
    openPlaylistModal: (state) => set({ playlistModal: state, playlistPicker: null, contextMenu: null }),
    closePlaylistModal: () => set({ playlistModal: null }),
    openPlaylistPicker: (trackId) => set({ playlistPicker: trackId, contextMenu: null }),
    closePlaylistPicker: () => set({ playlistPicker: null }),
    askConfirm: (state) => set({ confirm: state, contextMenu: null }),
    closeConfirm: () => set({ confirm: null }),
    openContextMenu: (state) => set({ contextMenu: state }),
    closeContextMenu: () => set({ contextMenu: null }),
    handleEscape: () => {
      const s = get();
      if (s.contextMenu) {
        set({ contextMenu: null });
        return;
      }
      if (s.confirm) {
        set({ confirm: null });
        return;
      }
      if (s.playlistModal) {
        set({ playlistModal: null });
        return;
      }
      if (s.playlistPicker) {
        set({ playlistPicker: null });
        return;
      }
      if (s.addMusicOpen) {
        set({ addMusicOpen: false });
        return;
      }
      if (s.coverEditorTrackId) {
        set({ coverEditorTrackId: null });
        return;
      }
      if (s.eqOpen) {
        set({ eqOpen: false });
        return;
      }
      if (s.queueOpen) {
        set({ queueOpen: false });
        return;
      }
      if (s.nowPlayingOpen) {
        set({ nowPlayingOpen: false });
        return;
      }
      if (s.sidebarOpen) set({ sidebarOpen: false });
    },

    importDirectoryPicker: async () => {
      if (get().importProgress || get().libraryLoading) {
        get().toast('Сканирование уже идёт — дождитесь завершения', 'info');
        return;
      }
      if (typeof window.showDirectoryPicker !== 'function') {
        document.getElementById('folder-input')?.click();
        return;
      }
      try {
        const handle = await window.showDirectoryPicker({ id: 'horizon-library', mode: 'read' });
        set({ addMusicOpen: false });
        await get().addDirectoryHandle(handle);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.error('Horizon: ошибка выбора папки', error);
        get().toast('Не удалось открыть папку. Попробуйте ещё раз.', 'error');
      }
    },
    triggerFolderFallback: () => document.getElementById('folder-input')?.click(),
    triggerFilesPicker: () => document.getElementById('file-input')?.click(),
    triggerBrowserFilesPicker: () => document.getElementById('browser-file-input')?.click(),

    addDirectoryHandle: async (handle, options) => {
      if (get().importProgress || get().libraryLoading) {
        get().toast('Сканирование уже идёт — дождитесь завершения', 'info');
        return;
      }
      let records: SourceRecord[] = [];
      try {
        records = await loadSourceRecords();
      } catch {
        records = [];
      }
      const existing = await findMatchingRecord(handle, records);
      if (existing) {
        if (options?.browser && existing.storage !== 'browser') {
          existing.storage = 'browser';
          try {
            await putSource(existing);
          } catch {
            // The handle still works for this session.
          }
        }
        await refreshSourceRecords([existing], 'rescan');
        return;
      }
      // A stable id keeps likes and playlists attached to a folder if it is disconnected and added again.
      const stableId = `src_${hashString(handle.name || 'Музыка')}`;
      const record: SourceRecord = {
        id: records.some((item) => item.id === stableId) ? uid('src') : stableId,
        name: handle.name || 'Музыка',
        kind: 'directory',
        handle,
        addedAt: Date.now(),
        ...(options?.browser ? { storage: 'browser' as const } : {}),
      };
      let persisted = true;
      try {
        await putSource(record);
      } catch (error) {
        persisted = false;
        console.warn('Horizon: не удалось сохранить доступ к папке', error);
      }
      set({ sources: [...get().sources, withSourceRecord(record)] });
      await refreshSourceRecords([record], 'add');
      if (!persisted && !options?.browser) {
        get().toast('Треки добавлены, но доступ к папке не сохранился: после перезагрузки выберите её снова', 'info');
      }
    },

    saveFilesToBrowser: async (files) => {
      if (get().importProgress || get().libraryLoading) {
        get().toast('Сканирование уже идёт — дождитесь завершения', 'info');
        return;
      }
      const filtered = files.filter(({ file, relativePath }) => isAudioFileName(relativePath || file.name));
      if (filtered.length === 0) {
        get().toast('Среди выбранных файлов нет поддерживаемых аудиоформатов', 'info');
        return;
      }
      if (!isBrowserLibrarySupported()) {
        get().toast('Браузер не поддерживает локальное хранилище. Обновите Safari/Chrome или используйте папку с музыкой.', 'error');
        return;
      }
      const totalBytes = filtered.reduce((sum, { file }) => sum + file.size, 0);
      try {
        const estimate = await navigator.storage.estimate?.();
        if (estimate?.quota && estimate.usage != null && estimate.quota - estimate.usage < totalBytes + 4 * 1024 * 1024) {
          get().toast('В локальном хранилище браузера недостаточно места для выбранных файлов', 'error');
          return;
        }
      } catch {
        // Some browsers do not expose an estimate; a write error will be reported below.
      }

      const previousSessionTracks = get().tracks.filter((track) => track.sourceId === 'session');
      // Even after a page reload (which drops session-only tracks) the cached
      // session metadata, likes, playlists and custom covers are still in
      // IndexedDB/localStorage. Keep their ids -> paths so the next browser
      // import can restore those covers and playlists.
      const cachedSessionTracks = await getCachedTracksBySource('session');
      const sessionTrackPaths = new Map<string, string>();
      for (const track of previousSessionTracks) sessionTrackPaths.set(track.id, track.relativePath);
      for (const track of cachedSessionTracks) {
        if (!sessionTrackPaths.has(track.id)) sessionTrackPaths.set(track.id, track.relativePath);
      }
      const wasEmpty = get().tracks.length === 0;
      setImportProgress({ label: 'Сохраняем музыку в браузер', done: 0, total: filtered.length });

      try {
        const handle = await getBrowserLibraryHandle(true);
        const result = await copyIncomingFilesToBrowserLibrary(handle, filtered, {
          onProgress: (done, total, name) =>
            setImportProgress({ label: `Сохраняем в браузер: ${name}`, done, total }),
        });
        set({ importProgress: null });

        if (result.copied === 0) {
          get().toast('Не удалось сохранить треки в браузере: возможно, не хватает места', 'error');
          return;
        }

        await get().addDirectoryHandle(handle, { browser: true });

        let migratedCount = 0;
        let migratedCovers = 0;
        if (sessionTrackPaths.size > 0) {
          const currentTracks = get().tracks;
          const byPath = new Map<string, Track>();
          const byBaseName = new Map<string, Track>();
          for (const track of currentTracks) {
            // Prefer the freshly scanned persistent tracks; the session copies
            // are still present until the migration below removes them.
            if (track.sourceId === 'session') continue;
            if (!byPath.has(track.relativePath)) byPath.set(track.relativePath, track);
            const baseName = track.relativePath.split('/').pop() ?? track.relativePath;
            if (!byBaseName.has(baseName)) byBaseName.set(baseName, track);
          }
          const idMap = new Map<string, string>();
          for (const [oldId, oldRelativePath] of sessionTrackPaths) {
            const oldBase = oldRelativePath.split('/').pop() ?? oldRelativePath;
            const target = byPath.get(oldRelativePath) ?? byBaseName.get(oldBase);
            if (target && target.id !== oldId) idMap.set(oldId, target.id);
          }
          if (idMap.size > 0) {
            migratedCount = idMap.size;
            const oldCoverIds: string[] = [];
            for (const oldId of idMap.keys()) {
              const newId = idMap.get(oldId);
              const blob = customCoverBlobs.get(oldId);
              if (!newId || !blob) continue;
              try {
                await putCustomCover(newId, blob);
                customCoverBlobs.set(newId, blob);
                oldCoverIds.push(oldId);
                migratedCovers += 1;
              } catch (error) {
                console.warn('Horizon: не удалось перенести свою обложку', error);
              }
            }
            const likedIds = [
              ...new Set(get().likedIds.map((id) => idMap.get(id) ?? id)),
            ];
            const playlists = get().playlists.map((playlist) => ({
              ...playlist,
              trackIds: [...new Set(playlist.trackIds.map((id) => idMap.get(id) ?? id))],
            }));
            set({ likedIds, playlists });
            if (oldCoverIds.length > 0) {
              await deleteCustomCovers(oldCoverIds);
              for (const oldId of oldCoverIds) customCoverBlobs.delete(oldId);
            }
            await deleteCachedTracks([...idMap.keys()]);
            applyTracks(get().tracks.filter((track) => !idMap.has(track.id)));
          }
        }

        if (result.failed > 0) {
          get().toast(
            `Сохранено в браузер ${tracksWord(result.copied)}, но ${result.failed} ${ruPlural(result.failed, 'файл', 'файла', 'файлов')} не записано — возможно, мало места`,
            'info',
          );
        } else {
          const migratedNote =
            migratedCount > 0
              ? ` Перенесено из временной медиатеки: ${tracksWord(migratedCount)}${migratedCovers > 0 ? ' и свои обложки' : ''}.`
              : '';
          get().toast(
            `Сохранено в браузер: ${tracksWord(result.copied)}. Теперь медиатека останется после перезагрузки.${migratedNote}`,
            'success',
          );
        }
        if (get().tracks.length > 0 && (wasEmpty || migratedCount > 0)) navigate('/library/tracks');
      } catch (error) {
        console.error('Horizon: ошибка сохранения музыки в браузер', error);
        set({ importProgress: null });
        get().toast('Не удалось сохранить музыку в браузер. Возможно, не хватает места.', 'error');
      }
    },

    importIncomingFiles: async (files) => {
      await scanIncoming(files);
    },

    handleDrop: async (dataTransfer) => {
      set({ dragActive: false });
      try {
        const payload = await collectDrop(dataTransfer);
        if (payload.directories.length === 0 && payload.files.length === 0) {
          get().toast('Не удалось распознать файлы. Попробуйте выбрать папку вручную.', 'info');
          return;
        }
        for (const directory of payload.directories) {
          await get().addDirectoryHandle(directory);
        }
        if (payload.files.length > 0) {
          await get().importIncomingFiles(payload.files);
        }
      } catch (error) {
        console.error('Horizon: ошибка перетаскивания', error);
        get().toast('Не удалось обработать перетаскивание', 'error');
      }
    },

    reconnectSources: async (ids) => {
      if (get().libraryLoading || get().importProgress) {
        get().toast('Сканирование уже идёт — дождитесь завершения', 'info');
        return;
      }
      const records = await loadSourceRecords();
      const targets = ids ? records.filter((record) => ids.includes(record.id)) : records;
      if (targets.length === 0) return;
      await refreshSourceRecords(targets, 'connect');
    },

    rescanLibrary: async () => {
      if (get().libraryLoading || get().importProgress) {
        get().toast('Сканирование уже идёт — дождитесь завершения', 'info');
        return;
      }
      const records = await loadSourceRecords();
      await refreshSourceRecords(records, 'rescan');
    },

    requestRemoveSource: (sourceId) => {
      const source = get().sources.find((item) => item.id === sourceId);
      if (!source) return;
      const browser = !!source.browser;
      get().askConfirm({
        title: browser ? 'Удалить музыку из браузера?' : `Отключить «${source.name}»?`,
        message: browser
          ? 'Треки и локальные копии аудиофайлов в браузере будут удалены, чтобы освободить место. Плейлисты и лайки сохранятся, но пропадут из медиатеки до повторного добавления. Оригинальные файлы на устройстве не тронуты.'
          : 'Треки этой папки исчезнут из медиатеки Horizon. Сами файлы на диске останутся нетронутыми. Подключить папку снова можно в любой момент.',
        confirmLabel: browser ? 'Удалить из браузера' : 'Отключить',
        danger: true,
        onConfirm: () => {
          void get().removeSource(sourceId);
        },
      });
    },

    removeSource: async (sourceId) => {
      set({ confirm: null });
      const source = get().sources.find((item) => item.id === sourceId);
      const removed = get().tracks.filter((track) => track.sourceId === sourceId);
      const next = get().tracks.filter((track) => track.sourceId !== sourceId);
      applyTracks(next);
      set({ sources: get().sources.filter((item) => item.id !== sourceId) });
      await deleteSourceRecord(sourceId);
      await pruneCachedTracks(sourceId, new Set());
      const removedIds = removed.map((track) => track.id);
      await deleteCustomCovers(removedIds);
      for (const id of removedIds) {
        customCoverBlobs.delete(id);
        customCoverUrls.delete(id);
      }
      for (const track of removed) {
        revokeIfBlob(track.audioUrl);
        revokeIfBlob(track.coverUrl);
      }
      if (source?.browser) {
        await removeBrowserLibrary();
        get().toast('Локальная копия музыки в браузере удалена', 'info');
      } else if (source) {
        get().toast(`Источник «${source.name}» отключён`, 'info');
      }
    },

    requestRemoveSessionTracks: () => {
      const count = get().tracks.filter((track) => track.sourceId === 'session').length;
      if (count === 0) return;
      get().askConfirm({
        title: 'Убрать временные треки?',
        message: `Из медиатеки исчезнут ${tracksWord(count)}, добавленные по отдельности. Файлы на диске останутся на месте.`,
        confirmLabel: 'Убрать',
        danger: true,
        onConfirm: () => {
          const sessionIds = get()
            .tracks.filter((track) => track.sourceId === 'session')
            .map((track) => track.id);
          void deleteCachedTracks(sessionIds);
          void deleteCustomCovers(sessionIds);
          for (const id of sessionIds) {
            customCoverBlobs.delete(id);
            customCoverUrls.delete(id);
          }
          applyTracks(get().tracks.filter((track) => track.sourceId !== 'session'));
          set({ confirm: null });
          get().toast('Временные треки убраны', 'info');
        },
      });
    },

    removeSessionTrack: (trackId) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track || track.sourceId !== 'session') return;
      void deleteCachedTracks([trackId]);
      void deleteCustomCovers([trackId]);
      customCoverBlobs.delete(trackId);
      customCoverUrls.delete(trackId);
      applyTracks(get().tracks.filter((item) => item.id !== trackId));
      get().toast(`«${track.title}» убран из медиатеки`, 'info');
    },

    createPlaylist: ({ name, description, addTrackId }) => {
      const cleanName = name.trim() || 'Мой плейлист';
      const cleanDescription = description.trim();
      const exists = addTrackId && get().tracks.some((track) => track.id === addTrackId);
      const now = Date.now();
      const playlist: Playlist = {
        id: uid('pl'),
        name: cleanName,
        description: cleanDescription,
        trackIds: addTrackId && exists ? [addTrackId] : [],
        createdAt: now,
        updatedAt: now,
      };
      set({ playlists: [...get().playlists, playlist], playlistModal: null, playlistPicker: null });
      get().toast(`Плейлист «${cleanName}» создан`, 'success');
      navigate(`/playlist/${playlist.id}`);
      return playlist.id;
    },

    updatePlaylist: (id, { name, description }) => {
      const cleanName = name.trim() || 'Мой плейлист';
      const cleanDescription = description.trim();
      set({
        playlists: get().playlists.map((playlist) =>
          playlist.id === id
            ? { ...playlist, name: cleanName, description: cleanDescription, updatedAt: Date.now() }
            : playlist,
        ),
        playlistModal: null,
      });
      get().toast('Плейлист обновлён', 'success');
    },

    requestDeletePlaylist: (playlistId) => {
      const playlist = get().playlists.find((item) => item.id === playlistId);
      if (!playlist) return;
      get().askConfirm({
        title: `Удалить плейлист «${playlist.name}»?`,
        message: 'Плейлист исчезнет из медиатеки. Треки и файлы останутся на месте — удаляется только список.',
        confirmLabel: 'Удалить',
        danger: true,
        onConfirm: () => get().deletePlaylist(playlistId),
      });
    },

    deletePlaylist: (playlistId) => {
      const playlist = get().playlists.find((item) => item.id === playlistId);
      set({
        playlists: get().playlists.filter((item) => item.id !== playlistId),
        confirm: null,
      });
      if (parseRoute(window.location.hash).name === 'playlist' && (parseRoute(window.location.hash) as { id?: string }).id === playlistId) {
        navigate('/library/playlists');
      }
      if (playlist) get().toast(`Плейлист «${playlist.name}» удалён`, 'info');
    },

    addToPlaylist: (playlistId, trackId) => {
      const playlist = get().playlists.find((item) => item.id === playlistId);
      if (!playlist || !get().tracks.some((track) => track.id === trackId)) return false;
      if (playlist.trackIds.includes(trackId)) {
        get().toast(`«${playlist.name}» уже содержит этот трек`, 'info');
        return false;
      }
      set({
        playlists: get().playlists.map((item) =>
          item.id === playlistId
            ? { ...item, trackIds: [...item.trackIds, trackId], updatedAt: Date.now() }
            : item,
        ),
        playlistPicker: null,
      });
      get().toast(`Добавлено в «${playlist.name}»`, 'success');
      return true;
    },

    removeFromPlaylist: (playlistId, trackId) => {
      const playlist = get().playlists.find((item) => item.id === playlistId);
      if (!playlist) return;
      set({
        playlists: get().playlists.map((item) =>
          item.id === playlistId
            ? { ...item, trackIds: item.trackIds.filter((id) => id !== trackId), updatedAt: Date.now() }
            : item,
        ),
      });
      get().toast(`Трек убран из «${playlist.name}»`, 'info');
    },

    toggleLike: (trackId) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      const liked = get().likedIds.includes(trackId);
      if (liked) {
        set({ likedIds: get().likedIds.filter((id) => id !== trackId) });
        get().toast('Убрано из «Любимых треков»', 'info');
      } else {
        set({ likedIds: [...get().likedIds, trackId] });
        get().toast('Добавлено в «Любимые треки»', 'success');
      }
    },

    playTrack: (trackId, contextIds) => {
      if (!get().tracks.some((track) => track.id === trackId)) return;
      if (contextIds && contextIds.length > 0) {
        get().playContext(contextIds, trackId);
        return;
      }
      if (get().currentTrackId === trackId) {
        get().togglePlay();
        return;
      }
      if (get().queue.includes(trackId)) {
        get().jumpToQueueIndex(get().queue.indexOf(trackId));
        return;
      }
      get().playContext(
        sortTracks(get().tracks, 'added').map((track) => track.id),
        trackId,
      );
    },

    playContext: (contextIds, startTrackId) => {
      let ids = playableIds(contextIds);
      if (ids.length === 0) return;
      let startId = startTrackId && ids.includes(startTrackId) ? startTrackId : ids[0];
      if (startTrackId && !ids.includes(startTrackId) && get().tracks.some((track) => track.id === startTrackId)) {
        ids = [startTrackId, ...ids];
        startId = startTrackId;
      }
      const shuffle = get().shuffle;
      let queue: string[];
      let queueIndex: number;
      if (shuffle && ids.length > 1) {
        queue = [startId, ...shuffleArray(ids.filter((id) => id !== startId))];
        queueIndex = 0;
      } else {
        queue = [...ids];
        queueIndex = queue.indexOf(startId);
      }
      set({ baseQueue: [...ids], queue, queueIndex, currentTime: 0 });
      loadTrack(startId, true);
    },

    shufflePlay: (contextIds) => {
      const ids = playableIds(contextIds);
      if (ids.length === 0) return;
      const start = ids[Math.floor(Math.random() * ids.length)];
      const queue = [start, ...shuffleArray(ids.filter((id) => id !== start))];
      set({ shuffle: true, baseQueue: [...ids], queue, queueIndex: 0, currentTime: 0 });
      loadTrack(start, true);
    },

    togglePlay: () => {
      const s = get();
      if (!s.currentTrackId) {
        const ids = sortTracks(s.tracks, 'added').map((track) => track.id);
        if (ids.length === 0) return;
        get().playContext(ids, ids[0]);
        return;
      }
      if (loadedTrackId !== s.currentTrackId || !loadedTrackUrl) {
        const track = s.tracks.find((item) => item.id === s.currentTrackId);
        if (!track) return;
        loadTrack(track.id, true);
        return;
      }
      if (audio.paused) {
        set({ isPlaying: true });
        attemptPlay();
      } else {
        audio.pause();
        set({ isPlaying: false });
      }
    },

    next: () => {
      const s = get();
      if (!s.queue.length) return;
      let index: number;
      if (s.queueIndex < s.queue.length - 1) {
        index = s.queueIndex + 1;
      } else if (s.repeat !== 'off') {
        index = 0;
      } else {
        return;
      }
      set({ queueIndex: index });
      loadTrack(s.queue[index], true);
    },

    prev: () => {
      const s = get();
      if (s.currentTime > 3) {
        get().seekTo(0);
        return;
      }
      if (!s.queue.length) return;
      let index: number;
      if (s.queueIndex > 0) {
        index = s.queueIndex - 1;
      } else if (s.repeat !== 'off' && s.queue.length > 1) {
        index = s.queue.length - 1;
      } else {
        get().seekTo(0);
        return;
      }
      set({ queueIndex: index });
      loadTrack(s.queue[index], true);
    },

    seekTo: (seconds) => {
      const s = get();
      if (!s.currentTrackId) return;
      const max =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : s.duration > 0
            ? s.duration
            : 0;
      const next = clamp(seconds, 0, max);
      try {
        audio.currentTime = next;
      } catch {
        // Some streams are not seekable; UI still reflects the requested time.
      }
      set({ currentTime: next });
    },

    seekBy: (delta) => {
      get().seekTo(get().currentTime + delta);
    },

    setVolume: (volume) => {
      const next = clamp(Number.isFinite(volume) ? volume : 0.72, 0, 1);
      audio.volume = next;
      audio.muted = false;
      set({ volume: next, muted: false });
    },

    toggleMute: () => {
      const next = !get().muted;
      audio.muted = next;
      set({ muted: next });
    },

    toggleShuffle: () => {
      const s = get();
      if (!s.currentTrackId) {
        set({ shuffle: !s.shuffle });
        return;
      }
      if (!s.shuffle) {
        const rest = s.baseQueue.filter((id) => id !== s.currentTrackId);
        set({
          shuffle: true,
          queue: [s.currentTrackId, ...shuffleArray(rest)],
          queueIndex: 0,
        });
      } else {
        let queue = [...s.baseQueue];
        let index = queue.indexOf(s.currentTrackId);
        if (index === -1) {
          queue = [s.currentTrackId, ...queue];
          index = 0;
        }
        if (queue.length === 0) {
          queue = [...s.queue];
          index = s.queueIndex;
        }
        set({ shuffle: false, queue, queueIndex: Math.max(0, index) });
      }
    },

    cycleRepeat: () => {
      const order: RepeatMode[] = ['off', 'all', 'one'];
      const index = order.indexOf(get().repeat);
      set({ repeat: order[(index + 1) % order.length] });
    },

    addToQueue: (trackId) => {
      const s = get();
      if (!s.tracks.some((track) => track.id === trackId)) return;
      if (s.queue.includes(trackId)) {
        get().toast('Трек уже в очереди', 'info');
        return;
      }
      if (!s.currentTrackId || s.queue.length === 0) {
        get().playContext([trackId], trackId);
        return;
      }
      const queue = [...s.queue, trackId];
      const baseQueue = s.baseQueue.includes(trackId) ? [...s.baseQueue] : [...s.baseQueue, trackId];
      set({ queue, baseQueue });
      get().toast('Добавлено в очередь', 'success');
    },

    playNext: (trackId) => {
      const s = get();
      if (!s.tracks.some((track) => track.id === trackId)) return;
      if (!s.currentTrackId || s.queue.length === 0) {
        get().playContext([trackId], trackId);
        return;
      }
      if (s.currentTrackId === trackId || s.queueIndex < 0) {
        get().toast('Трек уже играет', 'info');
        return;
      }
      let queue = [...s.queue];
      let queueIndex = s.queueIndex;
      const existingIndex = queue.indexOf(trackId);
      if (existingIndex !== -1) {
        queue.splice(existingIndex, 1);
        if (existingIndex < queueIndex) queueIndex -= 1;
        else if (existingIndex === queueIndex) {
          get().toast('Трек уже играет', 'info');
          return;
        }
      }
      queue.splice(queueIndex + 1, 0, trackId);
      let baseQueue = s.baseQueue.filter((id) => id !== trackId);
      const baseCurrent = baseQueue.indexOf(s.currentTrackId);
      if (baseCurrent >= 0) baseQueue.splice(baseCurrent + 1, 0, trackId);
      else baseQueue.push(trackId);
      set({ queue, queueIndex, baseQueue });
      get().toast('Будет сыграно следующим', 'success');
    },

    jumpToQueueIndex: (index) => {
      const s = get();
      if (index < 0 || index >= s.queue.length) return;
      set({ queueIndex: index });
      loadTrack(s.queue[index], true);
    },

    removeFromQueue: (index) => {
      const s = get();
      if (index <= s.queueIndex || index < 0 || index >= s.queue.length) return;
      const id = s.queue[index];
      set({
        queue: s.queue.filter((_, itemIndex) => itemIndex !== index),
        baseQueue: s.baseQueue.filter((item) => item !== id),
      });
    },

    clearUpcoming: () => {
      const s = get();
      if (s.queueIndex >= s.queue.length - 1) return;
      const queue = s.queue.slice(0, s.queueIndex + 1);
      const keep = new Set(queue);
      set({ queue, baseQueue: s.baseQueue.filter((id) => keep.has(id)) });
      get().toast('Очередь очищена', 'info');
    },

    toggleEqEnabled: () => {
      const next = !get().eqEnabled;
      set({ eqEnabled: next });
      const state = get();
      applyEqToGraph(state.eqBandGains, state.eqPreamp, next, true);
    },

    toggleEqAuto: () => {
      const s = get();
      if (s.eqAuto) {
        set({ eqAuto: false });
        return;
      }
      const track = s.tracks.find((item) => item.id === s.currentTrackId);
      const preset = getPresetForGenre(track?.genre);
      set({
        eqAuto: true,
        eqEnabled: true,
        eqPresetId: preset.id,
        eqBandGains: [...preset.bands],
        eqPreamp: preset.preamp,
      });
      applyEqToGraph(preset.bands, preset.preamp, true, true);
    },

    selectEqPreset: (id) => {
      const preset = getEqPreset(id);
      set({
        eqEnabled: true,
        eqAuto: false,
        eqPresetId: preset.id,
        eqBandGains: [...preset.bands],
        eqPreamp: preset.preamp,
      });
      applyEqToGraph(preset.bands, preset.preamp, true, true);
    },

    setEqBand: (index, value) => {
      const s = get();
      if (index < 0 || index >= s.eqBandGains.length) return;
      const bands = [...s.eqBandGains];
      bands[index] = clampEqGain(value);
      set({ eqEnabled: true, eqAuto: false, eqPresetId: 'custom', eqBandGains: bands });
      applyEqToGraph(bands, s.eqPreamp, true, true);
    },

    setEqPreamp: (value) => {
      const s = get();
      const preamp = clampEqPreamp(value);
      set({ eqEnabled: true, eqAuto: false, eqPresetId: 'custom', eqPreamp: preamp });
      applyEqToGraph(s.eqBandGains, preamp, true, true);
    },

    resetEq: () => {
      const flat = getEqPreset('flat');
      set({
        eqEnabled: true,
        eqAuto: false,
        eqPresetId: flat.id,
        eqBandGains: [...flat.bands],
        eqPreamp: flat.preamp,
      });
      applyEqToGraph(flat.bands, flat.preamp, true, true);
    },

    handleEnded: () => {
      const s = get();
      if (!s.currentTrackId) return;
      if (s.repeat === 'one') {
        try {
          audio.currentTime = 0;
        } catch {
          // ignore
        }
        set({ currentTime: 0, isPlaying: true });
        attemptPlay();
        return;
      }
      if (s.queueIndex < s.queue.length - 1 || s.repeat === 'all') {
        get().next();
        return;
      }
      set({ isPlaying: false, currentTime: s.duration });
    },
  };
});

function bindAudioEvents(): void {
  audio.addEventListener('play', () => {
    useAppStore.setState({ isPlaying: true });
    try {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    } catch {
      // ignore
    }
  });
  audio.addEventListener('pause', () => {
    useAppStore.setState({ isPlaying: false });
    try {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    } catch {
      // ignore
    }
  });
  audio.addEventListener('timeupdate', () => {
    const state = useAppStore.getState();
    if (state.currentTrackId && state.currentTrackId === loadedTrackId) {
      useAppStore.setState({ currentTime: audio.currentTime });
      updateMediaPosition();
    }
  });
  audio.addEventListener('seeked', () => updateMediaPosition(true));
  const syncDuration = () => {
    const state = useAppStore.getState();
    if (!state.currentTrackId || state.currentTrackId !== loadedTrackId) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      useAppStore.setState({ duration: audio.duration });
      updateMediaPosition(true);
    }
  };
  audio.addEventListener('loadedmetadata', syncDuration);
  audio.addEventListener('durationchange', syncDuration);
  audio.addEventListener('ended', () => {
    useAppStore.getState().handleEnded();
  });
  audio.addEventListener('error', () => {
    const state = useAppStore.getState();
    if (!state.currentTrackId || state.currentTrackId !== loadedTrackId) return;
    useAppStore.setState({ isPlaying: false });
    const track = state.tracks.find((item) => item.id === state.currentTrackId);
    reportPlaybackError(track?.title);
  });

  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        const state = useAppStore.getState();
        if (!state.isPlaying) state.togglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        const state = useAppStore.getState();
        if (state.isPlaying) state.togglePlay();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => useAppStore.getState().prev());
      navigator.mediaSession.setActionHandler('nexttrack', () => useAppStore.getState().next());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        useAppStore.getState().seekBy(-(details.seekOffset ?? 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        useAppStore.getState().seekBy(details.seekOffset ?? 10);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') useAppStore.getState().seekTo(details.seekTime);
      });
    } catch {
      // Media Session support varies between browsers.
    }
  }
}

bindAudioEvents();

let lastPersisted = '';
useAppStore.subscribe((state, previous) => {
  const changed =
    state.likedIds !== previous.likedIds ||
    state.playlists !== previous.playlists ||
    state.librarySort !== previous.librarySort ||
    state.volume !== previous.volume ||
    state.muted !== previous.muted ||
    state.shuffle !== previous.shuffle ||
    state.repeat !== previous.repeat ||
    state.queue !== previous.queue ||
    state.baseQueue !== previous.baseQueue ||
    state.queueIndex !== previous.queueIndex ||
    state.currentTrackId !== previous.currentTrackId ||
    state.eqEnabled !== previous.eqEnabled ||
    state.eqAuto !== previous.eqAuto ||
    state.eqPresetId !== previous.eqPresetId ||
    state.eqBandGains !== previous.eqBandGains ||
    state.eqPreamp !== previous.eqPreamp;
  if (!changed) return;
  const prefs: PersistedPrefs = {
    likedIds: state.likedIds,
    playlists: state.playlists,
    librarySort: state.librarySort,
    volume: state.volume,
    muted: state.muted,
    shuffle: state.shuffle,
    repeat: state.repeat,
    queue: state.queue,
    baseQueue: state.baseQueue,
    queueIndex: state.queueIndex,
    currentTrackId: state.currentTrackId,
    eqEnabled: state.eqEnabled,
    eqAuto: state.eqAuto,
    eqPresetId: state.eqPresetId,
    eqBandGains: state.eqBandGains,
    eqPreamp: state.eqPreamp,
  };
  const serialized = JSON.stringify(prefs);
  if (serialized === lastPersisted) return;
  lastPersisted = serialized;
  try {
    localStorage.setItem(PREFS_KEY, serialized);
  } catch {
    // Storage can be unavailable in private mode; the app remains usable.
  }
});

export function getCurrentTrack(): Track | undefined {
  const state = useAppStore.getState();
  return state.currentTrackId ? state.tracks.find((track) => track.id === state.currentTrackId) : undefined;
}

export function fileToIncoming(file: File, fromFolder: boolean): IncomingFile {
  return { file, relativePath: relativePathForFile(file, fromFolder) };
}
