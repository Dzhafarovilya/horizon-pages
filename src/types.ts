export type RepeatMode = 'off' | 'all' | 'one';

export type TrackSort = 'added' | 'title' | 'artist' | 'album' | 'duration';

export type LibraryTab = 'tracks' | 'albums' | 'artists' | 'playlists';

export interface TrackMeta {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre?: string;
  year?: number;
  trackNo?: number;
  discNo?: number;
  duration: number;
  /** Technical data from the original file — used for the quality badge and the audio panel. */
  codec?: string;
  container?: string;
  bitrate?: number;
  sampleRate?: number;
  bitsPerSample?: number;
  lossless?: boolean;
}

export interface Track extends TrackMeta {
  id: string;
  sourceId: string;
  relativePath: string;
  coverUrl?: string;
  audioUrl: string;
  addedAt: number;
  fileSize?: number;
  fileModified?: number;
  /** A user-supplied cover stored in IndexedDB; `coverUrl` is its blob URL. */
  customCover?: boolean;
  /** Embedded/tag cover URL kept aside while a custom cover is displayed. */
  baseCoverUrl?: string;
}

export interface CustomCoverRecord {
  id: string;
  blob: Blob;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SourceInfo {
  id: string;
  name: string;
  addedAt: number;
  trackCount: number;
  needsPermission: boolean;
  /** True for the browser-local OPFS copy (not a folder on disk). */
  browser?: boolean;
}

export interface SourceRecord {
  id: string;
  name: string;
  kind: 'directory';
  handle: FileSystemDirectoryHandle;
  addedAt: number;
  /** Marks the persistent OPFS copy created by "Сохранить в браузер". */
  storage?: 'browser';
}

export interface CachedTrack {
  id: string;
  sourceId: string;
  relativePath: string;
  size: number;
  lastModified: number;
  addedAt: number;
  meta: TrackMeta;
  cover?: Blob;
}

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ImportProgress {
  label: string;
  done: number;
  total: number;
}

export interface PlaylistModalState {
  mode: 'create' | 'edit';
  playlistId?: string;
  addTrackId?: string;
}

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}

export interface ContextMenuState {
  trackId: string;
  x: number;
  y: number;
  contextIds: string[];
  playlistId?: string;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  coverUrl?: string;
  year?: number;
  genre?: string;
  trackIds: string[];
  duration: number;
  addedAt: number;
}

export interface Artist {
  id: string;
  name: string;
  coverUrl?: string;
  trackIds: string[];
  albumIds: string[];
}
