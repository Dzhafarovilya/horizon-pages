/**
 * Lossless AIFF / AIFC (PCM) → WAV conversion for browsers that cannot decode
 * AIFF natively (Chromium-based browsers). The original samples are kepty bit
 * for bit; only the container and byte order change.
 */

function fourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function readExtended80(view: DataView, offset: number): number {
  const exponent = view.getUint16(offset, false) & 0x7fff;
  const high = view.getUint32(offset + 2, false);
  const low = view.getUint32(offset + 6, false);
  if (exponent === 0 && high === 0 && low === 0) return 0;
  const mantissa = high * 2 ** -31 + low * 2 ** -63;
  return mantissa * 2 ** (exponent - 16383);
}

function writeAscii(target: Uint8Array, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) target[offset + i] = value.charCodeAt(i) & 0xff;
}

export async function convertAiffToWavBlob(source: Blob): Promise<Blob> {
  const buffer = await source.arrayBuffer();
  const view = new DataView(buffer);
  if (buffer.byteLength < 12 || fourCC(view, 0) !== 'FORM') {
    throw new Error('Файл не является AIFF');
  }
  const formType = fourCC(view, 8);
  if (formType !== 'AIFF' && formType !== 'AIFC') {
    throw new Error(`Неизвестный формат AIFF: ${formType}`);
  }

  let channels = 0;
  let frames = 0;
  let bits = 0;
  let sampleRate = 0;
  let compression = 'NONE';
  let soundDataOffset = -1;
  let soundDataLength = 0;

  let cursor = 12;
  while (cursor + 8 <= buffer.byteLength) {
    const id = fourCC(view, cursor);
    const size = view.getUint32(cursor + 4, false);
    const body = cursor + 8;
    if (id === 'COMM') {
      channels = view.getUint16(body, false);
      frames = view.getUint32(body + 2, false);
      bits = view.getUint16(body + 6, false);
      sampleRate = Math.round(readExtended80(view, body + 8));
      if (formType === 'AIFC' && size >= 22) {
        compression = fourCC(view, body + 18);
      }
    } else if (id === 'SSND') {
      const offset = view.getUint32(body, false);
      const blockSize = view.getUint32(body + 4, false);
      soundDataOffset = body + 8 + offset + blockSize;
      soundDataLength = size - 8 - offset - blockSize;
      break;
    }
    cursor = body + size + (size % 2);
  }

  if (!channels || !frames || !bits || !sampleRate || soundDataOffset < 0) {
    throw new Error('В AIFF-файле не найдены аудиоданные');
  }
  const bytesPerSample = Math.ceil(bits / 8);
  const frameBytes = bytesPerSample * channels;
  const dataLength = Math.min(frames * frameBytes, soundDataLength, buffer.byteLength - soundDataOffset);
  if (dataLength <= 0) throw new Error('Пустые аудиоданные AIFF');

  const littleEndianInput = compression === 'sowt';
  if (formType === 'AIFC' && !['NONE', 'twos', 'sowt'].includes(compression)) {
    throw new Error(`Сжатие AIFC «${compression}» не поддерживается`);
  }

  const pcm = new Uint8Array(dataLength);
  const sourceBytes = new Uint8Array(buffer, soundDataOffset, dataLength);
  if (bits === 8) {
    // AIFF 8-bit PCM is signed; WAV 8-bit PCM is unsigned.
    for (let i = 0; i < dataLength; i += 1) pcm[i] = (sourceBytes[i] + 128) & 0xff;
  } else if (bits === 16 || bits === 24 || bits === 32) {
    for (let i = 0; i < dataLength; i += bytesPerSample) {
      if (littleEndianInput) {
        pcm.set(sourceBytes.subarray(i, i + bytesPerSample), i);
      } else {
        for (let b = 0; b < bytesPerSample; b += 1) {
          pcm[i + b] = sourceBytes[i + bytesPerSample - 1 - b];
        }
      }
    }
  } else {
    throw new Error(`Разрядность AIFF ${bits} бит не поддерживается`);
  }

  const headerSize = 44;
  const wav = new Uint8Array(headerSize + pcm.length);
  const out = new DataView(wav.buffer);
  writeAscii(wav, 0, 'RIFF');
  out.setUint32(4, 36 + pcm.length, true);
  writeAscii(wav, 8, 'WAVE');
  writeAscii(wav, 12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * channels * bytesPerSample, true);
  out.setUint16(32, channels * bytesPerSample, true);
  out.setUint16(34, bits, true);
  writeAscii(wav, 36, 'data');
  out.setUint32(40, pcm.length, true);
  wav.set(pcm, headerSize);

  return new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' });
}

export function isAiffPath(path: string): boolean {
  return /\.(aif|aiff|aifc)$/i.test(path);
}
