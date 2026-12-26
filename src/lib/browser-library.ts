import type { IncomingFile } from './importer';

/**
 * Persistent, browser-local copy of selected music.
 *
 * Safari on iPhone has no persistent File System Access directory handles, so
 * "add files" used to be session-only there. This module copies selected audio
 * into the Origin Private File System (OPFS), which the normal folder scanner
 * can read like any other directory. The directory handle is stored in
 * IndexedDB (sources) and restored automatically on the next launch.
 */
export const BROWSER_LIBRARY_DIR_NAME = 'Horizon Local Library';
export const BROWSER_LIBRARY_LABEL = 'Музыка в браузере';

export interface BrowserCopyResult {
  copied: number;
  failed: number;
  bytes: number;
}

export interface BrowserCopyOptions {
  onProgress?: (done: number, total: number, name: string) => void;
}

export function isBrowserLibrarySupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.storage &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

export async function getBrowserLibraryHandle(create = true): Promise<FileSystemDirectoryHandle> {
  if (!isBrowserLibrarySupported()) throw new Error('BROWSER_STORAGE_UNSUPPORTED');
  // Ask the browser to keep this origin's storage (best effort; may be ignored).
  try {
    await navigator.storage.persist?.();
  } catch {
    // Not supported / denied: OPFS still works, just without the persistence hint.
  }
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(BROWSER_LIBRARY_DIR_NAME, { create });
}

export async function removeBrowserLibrary(): Promise<void> {
  if (!isBrowserLibrarySupported()) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(BROWSER_LIBRARY_DIR_NAME, { recursive: true });
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') {
      console.warn('Horizon: не удалось удалить локальную копию музыки', error);
    }
  }
}

function safeSegment(value: string): string {
  // OPFS names are path segments on some platforms; keep them portable.
  return value.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').trim() || 'audio';
}

/**
 * Copy incoming audio files into the OPFS library, preserving relative folders
 * when a folder selection supplied them. Files with the same relative path are
 * overwritten, so re-running an import does not create duplicates.
 */
export async function copyIncomingFilesToBrowserLibrary(
  library: FileSystemDirectoryHandle,
  incoming: IncomingFile[],
  options: BrowserCopyOptions = {},
): Promise<BrowserCopyResult> {
  let copied = 0;
  let failed = 0;
  let bytes = 0;
  let outOfSpace = false;
  const total = incoming.length;

  for (let index = 0; index < incoming.length; index += 1) {
    const { file, relativePath } = incoming[index];
    if (outOfSpace) {
      failed += 1;
      continue;
    }
    const parts = relativePath
      .replace(/\\/g, '/')
      .split('/')
      .filter((part) => part && part !== '.' && part !== '..')
      .map(safeSegment);
    const name = parts.pop() || safeSegment(file.name);
    try {
      let directory = library;
      for (const part of parts) {
        directory = await directory.getDirectoryHandle(part, { create: true });
      }
      const fileHandle = await directory.getFileHandle(name, { create: true });
      const writable = await fileHandle.createWritable();
      try {
        await writable.write(file);
        await writable.close();
      } catch (error) {
        await writable.abort?.().catch(() => undefined);
        throw error;
      }
      copied += 1;
      bytes += file.size;
    } catch (error) {
      failed += 1;
      console.warn('Horizon: не удалось сохранить файл в браузере', name, error);
      if (
        error instanceof DOMException &&
        (error.name === 'QuotaExceededError' || error.name === 'NotEnoughSpaceError')
      ) {
        outOfSpace = true;
      }
    }
    options.onProgress?.(index + 1, total, file.name);
  }

  return { copied, failed, bytes };
}
