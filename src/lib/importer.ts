import type { CachedTrack, Track } from '../types';
import { getCachedTrack, putCachedTrack } from './db';
import { hashString } from './format';
import { extractMetadata, isAiffFileName, isAudioFileName } from './metadata';
import { convertAiffToWavBlob } from './aiff';

export interface IncomingFile {
  file: File;
  relativePath: string;
}

export interface FileEntry {
  relativePath: string;
  getFile: () => Promise<File>;
}

export interface ScanResult {
  tracks: Track[];
  errors: number;
  total: number;
}

export interface ScanCallbacks {
  onProgress?: (done: number, total: number) => void;
}

const SKIPPED_DIRECTORIES = new Set([
  '$recycle.bin',
  'system volume information',
  'node_modules',
  '.git',
  '@eadir',
  '#recycle',
  'lost+found',
]);

const MAX_FILES_PER_SOURCE = 8000;

export function trackIdFor(sourceId: string, relativePath: string): string {
  return `tr_${hashString(`${sourceId}\u0000${relativePath}`)}`;
}

export function relativePathForFile(file: File, stripRoot: boolean): string {
  const withPath = file as File & { webkitRelativePath?: string };
  let path = (withPath.webkitRelativePath || file.name).replace(/\\/g, '/').replace(/^\/+/, '');
  if (stripRoot) {
    const slash = path.indexOf('/');
    if (slash >= 0) path = path.slice(slash + 1);
  }
  return path || file.name;
}

interface DirectoryLike {
  entries(): AsyncIterable<[string, FileSystemHandle]>;
}

export async function collectDirectoryEntries(
  handle: FileSystemDirectoryHandle,
): Promise<{ entries: FileEntry[]; truncated: boolean }> {
  const entries: FileEntry[] = [];
  let truncated = false;
  const walk = async (directory: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    let iterator: AsyncIterable<[string, FileSystemHandle]>;
    try {
      iterator = (directory as unknown as DirectoryLike).entries();
    } catch {
      return;
    }
    try {
      for await (const [name, child] of iterator) {
        if (entries.length >= MAX_FILES_PER_SOURCE) {
          truncated = true;
          return;
        }
        if (!name || name.startsWith('.') || SKIPPED_DIRECTORIES.has(name.toLocaleLowerCase('en'))) {
          continue;
        }
        if (child.kind === 'directory') {
          await walk(child as FileSystemDirectoryHandle, `${prefix}${name}/`);
          if (truncated) return;
        } else if (child.kind === 'file' && isAudioFileName(name)) {
          const fileHandle = child as FileSystemFileHandle;
          entries.push({
            relativePath: `${prefix}${name}`,
            getFile: () => fileHandle.getFile(),
          });
        }
      }
    } catch (error) {
      console.warn('Horizon: не удалось прочитать часть папки', directory, error);
    }
  };
  await walk(handle, '');
  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'ru', { numeric: true }));
  return { entries, truncated };
}

function buildTrackFromCache(
  cached: CachedTrack,
  id: string,
  sourceId: string,
  relativePath: string,
  coverUrl: string | undefined,
  audioUrl: string,
  file: File,
): Track {
  return {
    ...cached.meta,
    id,
    sourceId,
    relativePath,
    coverUrl,
    audioUrl,
    addedAt: cached.addedAt ?? Date.now(),
    fileSize: file.size,
    fileModified: file.lastModified,
  };
}

/**
 * Most lossless formats (FLAC, WAV) are decoded by Chromium natively. AIFF is
 * not, so we repackage its PCM into a WAV container in-memory (bit for bit).
 */
async function preparePlaybackBlob(file: File, relativePath: string): Promise<Blob> {
  if (!isAiffFileName(relativePath) && !isAiffFileName(file.name)) return file;
  try {
    return await convertAiffToWavBlob(file);
  } catch (error) {
    console.warn('Horizon: не удалось конвертировать AIFF для воспроизведения', relativePath, error);
    return file;
  }
}

async function scanEntries(
  entries: FileEntry[],
  sourceId: string,
  existing: Map<string, Track>,
  callbacks: ScanCallbacks = {},
): Promise<ScanResult> {
  const total = entries.length;
  callbacks.onProgress?.(0, total);
  const results: Array<Track | null> = new Array(total).fill(null);
  const scanStartedAt = Date.now();
  let errors = 0;
  let done = 0;
  let cursor = 0;

  const processEntry = async (entry: FileEntry, entryIndex: number): Promise<Track> => {
    const file = await entry.getFile();
    const id = trackIdFor(sourceId, entry.relativePath);
    const existingTrack = existing.get(id);
    const cached = await getCachedTrack(id);
    const cacheValid =
      !!cached &&
      cached.sourceId === sourceId &&
      cached.relativePath === entry.relativePath &&
      cached.size === file.size &&
      cached.lastModified === file.lastModified &&
      !!cached.meta &&
      typeof cached.meta.title === 'string' &&
      // Old cache entries predate technical metadata; re-read them once.
      (cached.meta.codec !== undefined || cached.meta.container !== undefined || cached.meta.lossless !== undefined);

    if (cacheValid && cached) {
      if (
        existingTrack &&
        existingTrack.fileSize === file.size &&
        existingTrack.fileModified === file.lastModified
      ) {
        return existingTrack;
      }
      const coverUrl = cached.cover ? URL.createObjectURL(cached.cover) : undefined;
      const playbackBlob = await preparePlaybackBlob(file, entry.relativePath);
      const audioUrl = URL.createObjectURL(playbackBlob);
      return buildTrackFromCache(cached, id, sourceId, entry.relativePath, coverUrl, audioUrl, file);
    }

    const { meta, cover } = await extractMetadata(file, entry.relativePath);
    // Keep the folder order for freshly imported items: entry 0 is the "newest".
    const addedAt = cached?.addedAt ?? scanStartedAt - entryIndex;
    const coverBlob = cover ?? cached?.cover;
    const coverUrl = coverBlob ? URL.createObjectURL(coverBlob) : undefined;
    const playbackBlob = await preparePlaybackBlob(file, entry.relativePath);
    const audioUrl = URL.createObjectURL(playbackBlob);
    await putCachedTrack({
      id,
      sourceId,
      relativePath: entry.relativePath,
      size: file.size,
      lastModified: file.lastModified,
      addedAt,
      meta,
      cover: coverBlob,
    });
    return {
      ...meta,
      id,
      sourceId,
      relativePath: entry.relativePath,
      coverUrl,
      audioUrl,
      addedAt,
      fileSize: file.size,
      fileModified: file.lastModified,
    };
  };

  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= total) return;
      const entry = entries[index];
      try {
        results[index] = await processEntry(entry, index);
      } catch (error) {
        errors += 1;
        console.warn('Horizon: не удалось прочитать трек', entry.relativePath, error);
      }
      done += 1;
      callbacks.onProgress?.(done, total);
    }
  };

  const concurrency = Math.min(4, Math.max(1, total));
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    tracks: results.filter((track): track is Track => track !== null),
    errors,
    total,
  };
}

export async function scanDirectoryHandle(
  sourceId: string,
  handle: FileSystemDirectoryHandle,
  existing: Map<string, Track>,
  callbacks: ScanCallbacks = {},
): Promise<ScanResult> {
  const { entries, truncated } = await collectDirectoryEntries(handle);
  const result = await scanEntries(entries, sourceId, existing, callbacks);
  if (truncated) {
    console.warn(`Horizon: обработаны первые ${MAX_FILES_PER_SOURCE} файлов папки`);
  }
  return result;
}

export async function scanIncomingFiles(
  files: IncomingFile[],
  existing: Map<string, Track>,
  callbacks: ScanCallbacks = {},
): Promise<ScanResult> {
  const entries: FileEntry[] = files.map(({ file, relativePath }) => ({
    relativePath: relativePath.replace(/^\/+/, ''),
    getFile: async () => file,
  }));
  return scanEntries(entries, 'session', existing, callbacks);
}

export async function queryHandlePermission(handle: FileSystemHandle): Promise<PermissionState> {
  if (typeof handle.queryPermission !== 'function') return 'granted';
  try {
    return await handle.queryPermission({ mode: 'read' });
  } catch {
    return 'granted';
  }
}

export async function requestHandlePermission(handle: FileSystemHandle): Promise<PermissionState> {
  if (typeof handle.requestPermission !== 'function') return 'granted';
  try {
    return await handle.requestPermission({ mode: 'read' });
  } catch {
    return 'denied';
  }
}
