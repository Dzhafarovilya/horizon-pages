import { parseBlob } from 'music-metadata';
import type { TrackMeta } from '../types';
import { normalizeCover } from './cover';

export const UNKNOWN_ARTIST = 'Неизвестный исполнитель';
export const UNKNOWN_ALBUM = 'Без альбома';

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'm4b',
  'aac',
  'flac',
  'ogg',
  'oga',
  'opus',
  'wav',
  'wave',
  'aif',
  'aiff',
  'aifc',
  'webm',
  'weba',
]);

export function isAiffFileName(fileName: string): boolean {
  return /\.(aif|aiff|aifc)$/i.test(fileName);
}

export function isAudioFileName(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return false;
  return AUDIO_EXTENSIONS.has(fileName.slice(dot + 1).toLocaleLowerCase('en'));
}

function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

function cleanTag(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function guessAlbumFromPath(relativePath: string): string | undefined {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length < 2) return undefined;
  const folder = parts[parts.length - 2];
  const ignored = new Set(['music', 'музыка', 'audio', 'аудио', 'tracks', 'треки', 'songs']);
  if (!folder || ignored.has(folder.toLocaleLowerCase('ru'))) return undefined;
  return cleanTag(folder);
}

export interface FilenameGuess {
  title: string;
  artist?: string;
  trackNo?: number;
}

export function guessFromFileName(fileName: string): FilenameGuess {
  let stem = stripExtension(fileName).replace(/_/g, ' ').trim();
  let trackNo: number | undefined;
  const trackMatch = stem.match(/^(\d{1,3})\s*[.)\-\s]\s*(.+)$/);
  if (trackMatch && trackMatch[2]) {
    trackNo = Number.parseInt(trackMatch[1], 10);
    stem = trackMatch[2].trim();
  }
  const parts = stem
    .split(/\s+[-–—]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      artist: cleanTag(parts[0]),
      title: cleanTag(parts[parts.length - 1]) ?? stem,
      trackNo,
    };
  }
  return {
    title: cleanTag(stem) ?? cleanTag(stripExtension(fileName)) ?? 'Без названия',
    trackNo,
  };
}

export function fallbackMeta(fileName: string, relativePath: string): TrackMeta {
  const guess = guessFromFileName(fileName);
  const artist = guess.artist ?? UNKNOWN_ARTIST;
  return {
    title: guess.title,
    artist,
    album: guessAlbumFromPath(relativePath) ?? UNKNOWN_ALBUM,
    albumArtist: artist,
    trackNo: guess.trackNo,
    duration: 0,
  };
}

export async function probeDuration(file: Blob): Promise<number> {
  if (typeof Audio === 'undefined') return 0;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number>((resolve) => {
      const audio = new Audio();
      let settled = false;
      const finish = (value: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        audio.removeAttribute('src');
        audio.load();
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(0), 5000);
      audio.preload = 'metadata';
      audio.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish(audio.duration);
        }
      });
      audio.addEventListener('durationchange', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) finish(audio.duration);
      });
      audio.addEventListener('error', () => finish(0));
      audio.src = url;
      audio.load();
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function getYear(common: {
  year?: number;
  date?: string;
  originalyear?: number;
}): number | undefined {
  if (typeof common.year === 'number' && common.year >= 1000 && common.year <= 3000) {
    return common.year;
  }
  if (typeof common.originalyear === 'number' && common.originalyear >= 1000 && common.originalyear <= 3000) {
    return common.originalyear;
  }
  const match = typeof common.date === 'string' ? common.date.match(/\b(19|20)\d{2}\b/) : null;
  return match ? Number.parseInt(match[0], 10) : undefined;
}

interface PictureLike {
  format?: string;
  data: Uint8Array;
  type?: string;
}

async function coverFromPictures(pictures: PictureLike[] | undefined): Promise<Blob | undefined> {
  if (!pictures || pictures.length === 0) return undefined;
  const picture =
    pictures.find((item) => /front/i.test(item.type ?? '')) ??
    pictures.find((item) => /cover/i.test(item.type ?? '')) ??
    pictures[0];
  if (!picture?.data || picture.data.length === 0) return undefined;
  try {
    const raw = new Blob([picture.data as unknown as BlobPart], {
      type: picture.format || 'image/jpeg',
    });
    return await normalizeCover(raw);
  } catch {
    return undefined;
  }
}

export interface ExtractedMetadata {
  meta: TrackMeta;
  cover?: Blob;
}

export async function extractMetadata(file: File, relativePath: string): Promise<ExtractedMetadata> {
  const fallback = fallbackMeta(file.name, relativePath);
  let parsed: Awaited<ReturnType<typeof parseBlob>> | null = null;
  try {
    parsed = await parseBlob(file, { duration: true, skipCovers: false });
  } catch (error) {
    const duration = await probeDuration(file);
    if (duration > 0) {
      return { meta: { ...fallback, duration } };
    }
    throw error;
  }

  const { common, format } = parsed;
  const artists = Array.isArray(common.artists)
    ? common.artists.map((name) => cleanTag(name)).filter((name): name is string => !!name)
    : [];
  const artist =
    artists.length > 0
      ? artists.join(', ')
      : cleanTag(common.artist) ?? fallback.artist ?? UNKNOWN_ARTIST;
  const album = cleanTag(common.album) ?? fallback.album ?? UNKNOWN_ALBUM;
  const albumArtist = cleanTag(common.albumartist) ?? artist;
  const title = cleanTag(common.title) ?? fallback.title;
  const genres = Array.isArray(common.genre)
    ? common.genre.map((genre) => cleanTag(genre)).filter((genre): genre is string => !!genre)
    : [];

  let duration =
    typeof format.duration === 'number' && Number.isFinite(format.duration) && format.duration > 0
      ? format.duration
      : 0;
  if (!duration) {
    duration = await probeDuration(file);
  }

  const trackNo =
    typeof common.track?.no === 'number' && common.track.no > 0
      ? common.track.no
      : fallback.trackNo;
  const discNo = typeof common.disk?.no === 'number' && common.disk.no > 0 ? common.disk.no : undefined;

  const meta: TrackMeta = {
    title,
    artist,
    album,
    albumArtist,
    genre: genres[0],
    year: getYear(common),
    trackNo,
    discNo,
    duration: Math.round(duration * 1000) / 1000,
    codec: cleanTag(format.codec),
    container: cleanTag(format.container),
    bitrate:
      typeof format.bitrate === 'number' && Number.isFinite(format.bitrate) && format.bitrate > 0
        ? Math.round(format.bitrate)
        : undefined,
    sampleRate:
      typeof format.sampleRate === 'number' && Number.isFinite(format.sampleRate) && format.sampleRate > 0
        ? format.sampleRate
        : undefined,
    bitsPerSample:
      typeof format.bitsPerSample === 'number' && Number.isFinite(format.bitsPerSample) && format.bitsPerSample > 0
        ? format.bitsPerSample
        : undefined,
    lossless: typeof format.lossless === 'boolean' ? format.lossless : undefined,
  };

  const cover = await coverFromPictures(common.picture as PictureLike[] | undefined);
  return { meta, cover };
}
