import type { IncomingFile } from './importer';

export interface DropPayload {
  directories: FileSystemDirectoryHandle[];
  files: IncomingFile[];
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (success: (file: File) => void, error?: (error: unknown) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: WebkitEntry[]) => void, error?: (error: unknown) => void) => void;
  };
}

type EntryItem = DataTransferItem & {
  webkitGetAsEntry?: () => WebkitEntry | null;
};

async function entryToFiles(entry: WebkitEntry, prefix: string, root: boolean): Promise<IncomingFile[]> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file?.(
        (result) => resolve(result),
        () => resolve(null),
      );
    });
    if (!file) return [];
    const relativePath = root ? file.name : `${prefix}${file.name}`;
    return [{ file, relativePath }];
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const collected: IncomingFile[] = [];
    const nextPrefix = root ? '' : `${prefix}${entry.name}/`;
    while (true) {
      const batch = await new Promise<WebkitEntry[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([]),
        );
      });
      if (batch.length === 0) break;
      for (const child of batch) {
        const childFiles = await entryToFiles(child, nextPrefix, false);
        collected.push(...childFiles);
      }
    }
    return collected;
  }
  return [];
}

async function collectViaEntries(items: EntryItem[]): Promise<IncomingFile[]> {
  const files: IncomingFile[] = [];
  for (const item of items) {
    const entry = item.webkitGetAsEntry?.();
    if (!entry) continue;
    const collected = await entryToFiles(entry, '', true);
    files.push(...collected);
  }
  return files;
}

export async function collectDrop(dataTransfer: DataTransfer): Promise<DropPayload> {
  const items = Array.from(dataTransfer.items ?? []).filter((item) => item.kind === 'file') as EntryItem[];
  const plainFiles = items.map((item) => item.getAsFile());
  const directories: FileSystemDirectoryHandle[] = [];
  const files: IncomingFile[] = [];

  if (items.length > 0 && typeof items[0].getAsFileSystemHandle === 'function') {
    const handles = await Promise.all(
      items.map(async (item) => {
        try {
          return (await item.getAsFileSystemHandle?.()) ?? null;
        } catch {
          return null;
        }
      }),
    );
    for (let i = 0; i < items.length; i += 1) {
      const handle = handles[i];
      if (handle?.kind === 'directory') {
        directories.push(handle as FileSystemDirectoryHandle);
        continue;
      }
      let file: File | null = plainFiles[i] ?? null;
      if (!file && handle?.kind === 'file') {
        try {
          file = await (handle as FileSystemFileHandle).getFile();
        } catch {
          file = null;
        }
      }
      if (file) files.push({ file, relativePath: file.name });
    }
    if (directories.length > 0 || files.length > 0) return { directories, files };
  }

  if (items.length > 0) {
    const viaEntries = await collectViaEntries(items);
    if (viaEntries.length > 0) return { directories, files: viaEntries };
  }

  for (const file of Array.from(dataTransfer.files ?? [])) {
    files.push({ file, relativePath: file.name });
  }
  return { directories, files };
}
