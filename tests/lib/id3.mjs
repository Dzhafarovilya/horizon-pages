/**
 * Minimal ID3v2.3 writer for the Volna demo tracks.
 *
 * Cyrillic text is stored as UTF-16LE with a BOM (encoding byte 1) — the most
 * portable choice for ID3v2.3. The front cover is embedded as an APIC frame
 * with MIME type image/jpeg and picture type 3 (Cover front).
 *
 * Frame sizes are plain 32-bit big-endian in ID3v2.3; only the tag header uses
 * the 28-bit syncsafe integer.
 */
import { Buffer } from 'node:buffer';

/** Encode a 28-bit integer in the ID3 syncsafe format. */
export function syncsafe(n) {
  if (!Number.isInteger(n) || n < 0 || n > 0x0fffffff) throw new RangeError('syncsafe value out of range');
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

function frame(id, body) {
  if (id.length !== 4) throw new Error(`Bad frame id ${id}`);
  const head = Buffer.alloc(10);
  head.write(id, 0, 'ascii');
  head.writeUInt32BE(body.length, 4);
  // status + format flags: 00 00
  return Buffer.concat([head, body]);
}

/** Text frame with UTF-16LE + BOM. */
function textFrame(id, text) {
  const body = Buffer.concat([Buffer.from([0x01, 0xff, 0xfe]), Buffer.from(String(text), 'utf16le')]);
  return frame(id, body);
}

/** Attached picture frame, front cover, JPEG. */
function apicFrame(image) {
  const head = Buffer.concat([
    Buffer.from([0x00]), // ISO-8859-1 description
    Buffer.from('image/jpeg', 'latin1'),
    Buffer.from([0x00]),
    Buffer.from([0x03]), // picture type: Cover (front)
    Buffer.from([0x00]), // empty description, null-terminated
  ]);
  return frame('APIC', Buffer.concat([head, image]));
}

/**
 * Build a complete ID3v2.3 tag (header + frames, no padding).
 * @param {{title:string,artist:string,album:string,albumArtist:string,trackNo:number,trackTotal?:number,year:number|string,genre:string,coverJpeg?:Buffer}} meta
 * @returns {Buffer}
 */
export function buildId3v23(meta) {
  const track = meta.trackTotal ? `${meta.trackNo}/${meta.trackTotal}` : String(meta.trackNo);
  const frames = [
    textFrame('TIT2', meta.title),
    textFrame('TPE1', meta.artist),
    textFrame('TALB', meta.album),
    textFrame('TPE2', meta.albumArtist),
    textFrame('TRCK', track),
    textFrame('TYER', String(meta.year)),
    textFrame('TCON', meta.genre),
  ];
  if (meta.coverJpeg && meta.coverJpeg.length > 0) frames.push(apicFrame(meta.coverJpeg));
  const body = Buffer.concat(frames);
  const header = Buffer.concat([Buffer.from('ID3', 'ascii'), Buffer.from([0x03, 0x00, 0x00]), syncsafe(body.length)]);
  return Buffer.concat([header, body]);
}

/** Read the basic ID3v2 header (version and total tag size, including header). */
export function readId3Header(buf) {
  if (buf.length < 10 || buf.subarray(0, 3).toString('ascii') !== 'ID3') return null;
  const major = buf[3];
  const minor = buf[4];
  const flags = buf[5];
  const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
  return { major, minor, flags, bodySize: size, totalSize: size + 10 };
}
