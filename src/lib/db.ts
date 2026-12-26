import type { CachedTrack, CustomCoverRecord, SourceRecord } from '../types';

// Kept from the pre-rebrand version on purpose: existing library handles and
// cached metadata survive the rename without re-importing the user's folders.
const DB_NAME = 'volna-db';
const DB_VERSION = 2;
const TRACKS = 'tracks';
const SOURCES = 'sources';
const COVERS = 'customCovers';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступен в этом браузере'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS)) {
        db.createObjectStore(TRACKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SOURCES)) {
        db.createObjectStore(SOURCES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(COVERS)) {
        db.createObjectStore(COVERS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Не удалось открыть базу данных'));
    request.onblocked = () => reject(new Error('База данных занята другой вкладкой'));
  });
  return dbPromise;
}

async function runRequest<T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ошибка IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция прервана'));
  });
}

export async function getCachedTrack(id: string): Promise<CachedTrack | undefined> {
  try {
    const result = await runRequest<CachedTrack | undefined>(TRACKS, 'readonly', (store) => store.get(id));
    return result ?? undefined;
  } catch {
    return undefined;
  }
}

export async function putCachedTrack(record: CachedTrack): Promise<void> {
  try {
    await runRequest(TRACKS, 'readwrite', (store) => store.put(record));
  } catch (error) {
    console.warn('Horizon: не удалось сохранить метаданные трека', error);
  }
}

export async function deleteCachedTracks(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRACKS, 'readwrite');
      const store = tx.objectStore(TRACKS);
      ids.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('Horizon: не удалось очистить кэш треков', error);
  }
}

export async function pruneCachedTracks(sourceId: string, keepIds: Set<string>): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRACKS, 'readwrite');
      const store = tx.objectStore(TRACKS);
      const cursorRequest = store.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        const record = cursor.value as CachedTrack;
        if (record.sourceId === sourceId && !keepIds.has(record.id)) {
          cursor.delete();
        }
        cursor.continue();
      };
      cursorRequest.onerror = () => reject(cursorRequest.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('Horizon: не удалось очистить устаревший кэш', error);
  }
}

export async function getCachedTracksBySource(sourceId: string): Promise<CachedTrack[]> {
  try {
    const records = await runRequest<CachedTrack[]>(TRACKS, 'readonly', (store) => store.getAll());
    return records.filter((record) => record.sourceId === sourceId);
  } catch {
    return [];
  }
}

export async function getSources(): Promise<SourceRecord[]> {
  try {
    const records = await runRequest<SourceRecord[]>(SOURCES, 'readonly', (store) => store.getAll());
    return records.sort((a, b) => a.addedAt - b.addedAt);
  } catch (error) {
    console.warn('Horizon: не удалось прочитать сохранённые папки', error);
    return [];
  }
}

export async function getSource(id: string): Promise<SourceRecord | undefined> {
  try {
    const record = await runRequest<SourceRecord | undefined>(SOURCES, 'readonly', (store) => store.get(id));
    return record ?? undefined;
  } catch {
    return undefined;
  }
}

export async function putSource(record: SourceRecord): Promise<void> {
  await runRequest(SOURCES, 'readwrite', (store) => store.put(record));
}

export async function deleteSourceRecord(id: string): Promise<void> {
  try {
    await runRequest(SOURCES, 'readwrite', (store) => store.delete(id));
  } catch (error) {
    console.warn('Horizon: не удалось удалить источник', error);
  }
}

export async function getCustomCovers(): Promise<Map<string, Blob>> {
  try {
    const records = await runRequest<CustomCoverRecord[]>(COVERS, 'readonly', (store) => store.getAll());
    return new Map(records.filter((record) => record.blob instanceof Blob).map((record) => [record.id, record.blob]));
  } catch (error) {
    console.warn('Horizon: не удалось прочитать пользовательские обложки', error);
    return new Map();
  }
}

export async function putCustomCover(id: string, blob: Blob): Promise<void> {
  await runRequest(COVERS, 'readwrite', (store) =>
    store.put({ id, blob, updatedAt: Date.now() } satisfies CustomCoverRecord),
  );
}

export async function deleteCustomCovers(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(COVERS, 'readwrite');
      const store = tx.objectStore(COVERS);
      ids.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('Horizon: не удалось удалить пользовательские обложки', error);
  }
}

export function resetDbConnection(): void {
  dbPromise?.then((db) => db.close()).catch(() => undefined);
  dbPromise = null;
}
