import type { Track, TrackMeta } from '../types';

export type QualitySource = Pick<
  TrackMeta,
  'codec' | 'container' | 'bitrate' | 'sampleRate' | 'bitsPerSample' | 'lossless'
> &
  Partial<Pick<Track, 'relativePath'>>;

export interface TrackQuality {
  codec: string;
  badge?: 'Hi-Res' | 'Lossless' | 'High';
  badgeTone?: 'hires' | 'lossless' | 'high';
  label: string;
  isLossless: boolean;
}

function codecLabel(source: QualitySource): string {
  const haystack = `${source.codec ?? ''} ${source.container ?? ''} ${source.relativePath ?? ''}`.toLocaleLowerCase('en');
  if (/flac/.test(haystack)) return 'FLAC';
  if (/aiff|aifc|\.aif\b|\.aiff\b/.test(haystack)) return 'AIFF';
  if (/alac/.test(haystack)) return 'ALAC';
  if (/wav|wave/.test(haystack)) return 'WAV';
  if (/opus/.test(haystack)) return 'Opus';
  if (/vorbis|ogg/.test(haystack)) return 'OGG Vorbis';
  if (/aac/.test(haystack)) return 'AAC';
  if (/mp3|mpeg 1 layer 3|mpeg-1 layer 3|mpeg layer 3|mpeg 2 layer 3/.test(haystack)) return 'MP3';
  if (/dsd|dsf|dff/.test(haystack)) return 'DSD';
  if (/ape\b|monkey/.test(haystack)) return 'APE';
  if (/pcm|lpcm/.test(haystack)) return source.lossless ? 'WAV' : 'PCM';
  if (source.codec) return source.codec.replace(/_/g, ' ');
  return 'Audio';
}

export function formatSampleRate(hz: number | undefined): string | undefined {
  if (!hz || !Number.isFinite(hz)) return undefined;
  const khz = hz / 1000;
  if (khz >= 1000) return `${(hz / 1000000).toFixed(1).replace('.', ',')} МГц`;
  return `${khz.toFixed(khz % 1 === 0 ? 0 : 1).replace('.', ',')} кГц`;
}

export function getTrackQuality(track: QualitySource): TrackQuality {
  const codec = codecLabel(track);
  const isLossless = track.lossless === true || ['FLAC', 'WAV', 'AIFF', 'ALAC', 'DSD', 'APE'].includes(codec);
  const parts: string[] = [];
  if (codec && codec !== 'Audio') parts.push(codec);
  if (track.bitsPerSample && track.bitsPerSample >= 8) parts.push(`${track.bitsPerSample} бит`);
  const rate = formatSampleRate(track.sampleRate);
  if (rate) parts.push(rate);
  if (!isLossless && track.bitrate && track.bitrate > 0) {
    parts.push(`${Math.round(track.bitrate / 1000)} кбит/с`);
  }
  if (parts.length === 0) {
    return { codec, label: 'Качество не указано', isLossless };
  }

  let badge: TrackQuality['badge'];
  let badgeTone: TrackQuality['badgeTone'];
  if (isLossless) {
    const hiRes = (track.bitsPerSample ?? 0) >= 24 || (track.sampleRate ?? 0) >= 88200;
    badge = hiRes ? 'Hi-Res' : 'Lossless';
    badgeTone = hiRes ? 'hires' : 'lossless';
  } else if ((track.bitrate ?? 0) >= 256000) {
    badge = 'High';
    badgeTone = 'high';
  }

  return {
    codec,
    badge,
    badgeTone,
    label: parts.join(' · '),
    isLossless,
  };
}

export function getSourceQualityLabel(track: Track | undefined): string {
  if (!track) return 'Нет активного трека';
  const quality = getTrackQuality(track);
  return quality.isLossless
    ? `${quality.label} — исходник без потерь, эквалайзер не перекодирует звук`
    : `${quality.label} — эквалайзер обрабатывает звук в 32-битном float без перекодирования`;
}
