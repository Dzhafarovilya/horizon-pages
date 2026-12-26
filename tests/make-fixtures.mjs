#!/usr/bin/env node
/**
 * Horizon — test fixture generator.
 *
 * Creates short, original, dark ambient/synth loops with ID3v2.3 tags, embedded
 * artwork and 256 kbps MP3 encoding. These files live only in tests/fixtures and
 * are never shipped with the app. Also writes a 24-bit / 96 kHz AIFF file to
 * exercise lossless playback and the Hi-Res badge.
 *
 *   node tests/make-fixtures.mjs
 */
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { Mp3Encoder } from '@breezystack/lamejs';
import { buildId3v23 } from './lib/id3.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT = join(__dirname, 'fixtures');
const MUSIC = join(OUT, 'music');
const HIRES = join(OUT, 'hires');
const SR = 44100;
const DURATION = 16;
const BITRATE = 256;

const ALBUMS = [
  {
    slug: 'after-midnight',
    title: 'After Midnight',
    artist: 'Vesper',
    genre: 'Synthwave',
    year: 2026,
    cover: 'artwork/cover-01.jpg',
    style: 'synthwave',
    tracks: ['After Midnight', 'Chrome Hearts', 'Crimson Hour'],
  },
  {
    slug: 'velvet-static',
    title: 'Velvet Static',
    artist: 'Sable',
    genre: 'Lo-Fi',
    year: 2026,
    cover: 'artwork/cover-02.jpg',
    style: 'lofi',
    tracks: ['Velvet Static', 'Slow Bloom', 'Peach Smoke'],
  },
  {
    slug: 'ashes-and-wine',
    title: 'Ashes & Wine',
    artist: 'The Hollow',
    genre: 'Rock',
    year: 2026,
    cover: 'artwork/cover-03.jpg',
    style: 'rock',
    tracks: ['Ashes & Wine', 'Wildfire'],
  },
  {
    slug: 'eclipse',
    title: 'Eclipse',
    artist: 'Nocturne',
    genre: 'Electronic',
    year: 2026,
    cover: 'artwork/cover-04.jpg',
    style: 'electronic',
    tracks: ['Eclipse', 'Rain on Glass'],
  },
  {
    slug: 'thorn-crown',
    title: 'Thorn Crown',
    artist: 'Aurelia',
    genre: 'R&B / Soul',
    year: 2026,
    cover: 'artwork/cover-05.jpg',
    style: 'rnb',
    tracks: ['Thorn Crown', 'Velvet Rope'],
  },
];

const STYLES = {
  synthwave: {
    bpm: 104,
    chords: [[57, 60, 64, 69], [53, 57, 60, 65], [48, 52, 55, 60], [55, 59, 62, 67]],
    bass: [33, 29, 36, 31],
    arp: 0.16,
    kick: 3,
    snare: 2,
    hat: 8,
    pad: 0.2,
    bassAmp: 0.35,
  },
  lofi: {
    bpm: 82,
    chords: [[52, 55, 59, 62], [48, 52, 55, 60], [57, 60, 64, 67], [55, 58, 62, 65]],
    bass: [40, 36, 45, 43],
    arp: 0.07,
    kick: 3,
    snare: 2,
    hat: 4,
    pad: 0.2,
    bassAmp: 0.3,
  },
  rock: {
    bpm: 126,
    chords: [[40, 47, 52, 55], [43, 50, 55, 58], [45, 52, 57, 60], [38, 45, 50, 53]],
    bass: [40, 43, 45, 38],
    arp: 0,
    kick: 1,
    snare: 2,
    hat: 8,
    pad: 0.07,
    bassAmp: 0.3,
  },
  electronic: {
    bpm: 120,
    chords: [[57, 60, 64, 69], [52, 55, 59, 64], [53, 57, 60, 65], [55, 59, 62, 67]],
    bass: [33, 40, 41, 43],
    arp: 0.18,
    kick: 4,
    snare: 2,
    hat: 8,
    pad: 0.16,
    bassAmp: 0.34,
  },
  rnb: {
    bpm: 86,
    chords: [[53, 57, 60, 64], [50, 53, 57, 60], [48, 52, 55, 59], [46, 50, 53, 58]],
    bass: [41, 38, 36, 34],
    arp: 0.04,
    kick: 3,
    snare: 2,
    hat: 8,
    pad: 0.17,
    bassAmp: 0.3,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiHz(m) {
  return 440 * 2 ** ((m - 69) / 12);
}

function synthTrack(styleName, seed) {
  const cfg = STYLES[styleName];
  const rnd = mulberry32(seed);
  const frames = Math.round(SR * DURATION);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const beat = 60 / cfg.bpm;
  const bar = beat * 4;
  let kickT = -10;
  let snareT = -10;
  let hatT = -10;
  let noiseSeed = seed || 1;
  const noise = () => {
    noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
    return (noiseSeed / 2147483648) - 1;
  };
  let lpL = 0;
  let lpR = 0;
  let lastKick = 0;
  let lastSnare = 0;
  let lastHat = 0;

  for (let i = 0; i < frames; i += 1) {
    const t = i / SR;
    const barPos = (t % bar) / bar;
    const chordIndex = Math.floor(t / bar) % cfg.chords.length;
    const chord = cfg.chords[chordIndex];
    const beatPos = (t % beat) / beat;
    const barBeat = Math.floor((t % bar) / beat);
    const eighth = Math.floor((t % beat) / (beat / 2));
    let l = 0;
    let r = 0;

    // Pad: detuned harmonic voices, slow breathing envelope.
    for (let n = 0; n < chord.length; n += 1) {
      const f = midiHz(chord[n]);
      const detune = 1 + (n - 1.5) * 0.0016;
      const lfo = 0.58 + 0.42 * Math.sin(2 * Math.PI * (0.07 + n * 0.013) * t + n);
      const voice =
        Math.sin(2 * Math.PI * f * detune * t + n * 0.6) * 0.55 +
        Math.sin(2 * Math.PI * f * 2 * detune * t + 0.4) * 0.16 +
        Math.sin(2 * Math.PI * f * 0.5 * t) * 0.06;
      const barSwell = 0.72 + 0.28 * Math.sin(Math.PI * barPos);
      l += voice * lfo * barSwell * (0.7 + 0.3 * Math.sin(2 * Math.PI * 0.13 * t));
      r += voice * lfo * barSwell * (0.7 + 0.3 * Math.sin(2 * Math.PI * 0.13 * t + 1.1));
    }
    l *= cfg.pad;
    r *= cfg.pad;

    // Bass — pulsing roots with a short sub tail.
    const bassF = midiHz(cfg.bass[chordIndex]);
    const bassEnv = styleName === 'rnb' ? Math.exp(-(t % beat) * 3.2) : Math.exp(-(t % beat) * 4.6);
    const bass =
      (Math.sin(2 * Math.PI * bassF * t) * 0.78 +
        Math.sin(2 * Math.PI * bassF * 2 * t) * 0.18 +
        Math.sin(2 * Math.PI * bassF * 0.5 * t) * 0.18) *
      bassEnv;
    l += bass * cfg.bassAmp;
    r += bass * cfg.bassAmp;

    // Arp / sparkle layer for synth-based styles.
    if (cfg.arp > 0) {
      const step = Math.floor(t / (beat / 4)) % 16;
      const noteIndex = [0, 2, 1, 3, 0, 2, 3, 1, 0, 2, 1, 3, 2, 0, 3, 1][step];
      const arpF = midiHz(chord[noteIndex] + 12);
      const arpEnv = Math.exp(-((t % (beat / 4)) / (beat / 4)) * 5.5);
      const wave = Math.sin(2 * Math.PI * arpF * t) * 0.62 + Math.sin(2 * Math.PI * arpF * 2 * t) * 0.16;
      const pan = step % 2 === 0 ? 0.25 : 0.75;
      l += wave * arpEnv * cfg.arp * (1 - pan * 0.7);
      r += wave * arpEnv * cfg.arp * (0.35 + pan * 0.65);
    }

    // Rock power chords — soft-clipped saw stack on beats 1 & 3.
    if (styleName === 'rock') {
      const accent = barBeat === 0 || barBeat === 2 ? 1 : 0.35;
      const env = Math.exp(-((t % (beat * 2)) / (beat * 2)) * 2.4) * accent;
      let ch = 0;
      for (const m of chord.slice(0, 3)) {
        const f = midiHz(m);
        for (let h = 1; h <= 5; h += 1) ch += Math.sin(2 * Math.PI * f * h * t) / h;
      }
      ch = Math.tanh(ch * 0.75) * env * 0.09;
      l += ch * 1.05;
      r += ch * 0.95;
    }

    // R&B keys — soft electric piano stabs.
    if (styleName === 'rnb') {
      const shift = (t % (beat * 2)) / (beat * 2);
      const env = Math.exp(-shift * 3.3) * (1 - Math.exp(-shift * 40));
      let keys = 0;
      for (let n = 0; n < chord.length; n += 1) {
        const f = midiHz(chord[n]);
        keys +=
          Math.sin(2 * Math.PI * f * t + n * 0.3) * 0.7 +
          Math.sin(2 * Math.PI * f * 2 * t + 0.2) * 0.22 +
          Math.sin(2 * Math.PI * f * 3 * t) * 0.08;
      }
      l += keys * env * 0.055;
      r += keys * env * 0.055;
    }

    // Drums.
    const beatCount = cfg.kick;
    const inBeatSlot = ((Math.floor(t / beat) % 4) + 4) % 4;
    const kickTrigger = beatCount === 4 || inBeatSlot === 0 || inBeatSlot === 2;
    if (kickTrigger && beatPos < 0.03 && Math.floor(t / beat) !== lastKick) {
      lastKick = Math.floor(t / beat);
      kickT = t;
    }
    const snareTrigger = inBeatSlot === 1 || inBeatSlot === 3;
    if (snareTrigger && ((t % beat) / beat) < 0.03 && Math.floor(t / beat) !== lastSnare) {
      lastSnare = Math.floor(t / beat);
      snareT = t;
    }
    const hatRate = cfg.hat === 8 ? 2 : 1;
    if (Math.floor(t / (beat / hatRate)) !== lastHat) {
      lastHat = Math.floor(t / (beat / hatRate));
      hatT = t;
    }
    const kt = t - kickT;
    if (kt >= 0 && kt < 0.34) {
      const f = 48 + 96 * Math.exp(-kt * 26);
      const e = Math.exp(-kt * 15);
      const k = Math.sin(2 * Math.PI * f * kt) * e;
      l += k * 0.45;
      r += k * 0.45;
    }
    const st = t - snareT;
    if (st >= 0 && st < 0.22) {
      const e = Math.exp(-st * 26);
      const s = (noise() * 0.76 + Math.sin(2 * Math.PI * 185 * st) * 0.35) * e;
      l += s * 0.2;
      r += s * 0.22;
    }
    const ht = t - hatT;
    if (ht >= 0 && ht < 0.08) {
      const e = Math.exp(-ht * 80);
      const n = noise();
      const h = (n - (n * 0.55)) * e;
      l += h * 0.055;
      r += h * 0.065;
    }

    if (styleName === 'lofi') {
      // Vinyl crackle, gentle low-pass and a bit of wobble.
      const crackle = rnd() > 0.9993 ? (rnd() - 0.5) * 0.5 : 0;
      lpL = lpL * 0.86 + l * 0.14;
      lpR = lpR * 0.86 + r * 0.14;
      l = lpL + crackle * 0.11;
      r = lpR + crackle * 0.1;
    }

    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (DURATION - t) / 1.4);
    const fade = Math.max(0, Math.min(fadeIn, fadeOut));
    left[i] = l * fade;
    right[i] = r * fade;
  }

  // Normalise to a safe peak and convert to 16-bit PCM.
  let peak = 0.001;
  for (let i = 0; i < frames; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = 0.82 / peak;
  const pcmL = new Int16Array(frames);
  const pcmR = new Int16Array(frames);
  for (let i = 0; i < frames; i += 1) {
    pcmL[i] = Math.max(-32768, Math.min(32767, Math.round(left[i] * gain * 32767)));
    pcmR[i] = Math.max(-32768, Math.min(32767, Math.round(right[i] * gain * 32767)));
  }
  return { left: pcmL, right: pcmR, frames };
}

function encodeMp3(left, right) {
  const encoder = new Mp3Encoder(2, SR, BITRATE);
  const chunks = [];
  const block = 1152 * 8;
  for (let i = 0; i < left.length; i += block) {
    const out = encoder.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block));
    if (out.length) chunks.push(Buffer.from(out));
  }
  const tail = encoder.flush();
  if (tail.length) chunks.push(Buffer.from(tail));
  return Buffer.concat(chunks);
}

function writeExtended80(buf, offset, value) {
  const exponent = Math.floor(Math.log2(value));
  const mantissa = value / 2 ** exponent;
  buf.writeUInt16BE(exponent + 16383, offset);
  buf.writeBigUInt64BE(BigInt(Math.round(mantissa * 2 ** 63)), offset + 2);
}

function aiffChunk(id, body) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'ascii');
  head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, body, body.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

function makeHiResAiff(id3) {
  const rate = 96000;
  const seconds = 6;
  const channels = 2;
  const bits = 24;
  const frames = rate * seconds;
  const bytesPerSample = 3;
  const data = Buffer.alloc(frames * channels * bytesPerSample);
  let off = 0;
  const notes = [57, 60, 64, 69, 67];
  for (let i = 0; i < frames; i += 1) {
    const t = i / rate;
    const env = Math.min(1, t / 0.7) * Math.min(1, (seconds - t) / 1.3);
    let l = 0;
    let r = 0;
    for (let n = 0; n < notes.length; n += 1) {
      const f = midiHz(notes[n]);
      const v = Math.sin(2 * Math.PI * f * t + n * 0.5) * 0.42 + Math.sin(2 * Math.PI * f * 2 * t) * 0.1;
      const lfo = 0.65 + 0.35 * Math.sin(2 * Math.PI * (0.11 + n * 0.02) * t + n);
      l += v * lfo * (n % 2 === 0 ? 1 : 0.78);
      r += v * lfo * (n % 2 === 0 ? 0.78 : 1);
    }
    const bass = Math.sin(2 * Math.PI * 55 * t) * 0.35 * Math.exp(-((t % 1.5) / 1.5) * 1.8);
    l = (l * 0.1 + bass) * env;
    r = (r * 0.1 + bass) * env;
    for (const value of [l, r]) {
      const v = Math.max(-8388607, Math.min(8388607, Math.round(value * 8388607)));
      data.writeIntBE(v, off, 3);
      off += 3;
    }
  }
  const comm = Buffer.alloc(18);
  comm.writeUInt16BE(channels, 0);
  comm.writeUInt32BE(frames, 2);
  comm.writeUInt16BE(bits, 6);
  writeExtended80(comm, 8, rate);
  const ssndHead = Buffer.alloc(8);
  ssndHead.writeUInt32BE(0, 0);
  ssndHead.writeUInt32BE(0, 4);
  const chunks = Buffer.concat([
    aiffChunk('COMM', comm),
    aiffChunk('SSND', Buffer.concat([ssndHead, data])),
    aiffChunk('ID3 ', id3),
  ]);
  const formHead = Buffer.alloc(12);
  formHead.write('FORM', 0, 'ascii');
  formHead.writeUInt32BE(4 + chunks.length, 4);
  formHead.write('AIFF', 8, 'ascii');
  return Buffer.concat([formHead, chunks]);
}

const manifest = {
  generatedAt: new Date().toISOString(),
  note: 'Тестовые фикстуры для автотестов Horizon. Не входят в поставку приложения.',
  tracks: [],
  hires: [],
};

await rm(MUSIC, { recursive: true, force: true });
await rm(HIRES, { recursive: true, force: true });
await mkdir(MUSIC, { recursive: true });
await mkdir(HIRES, { recursive: true });

let seed = 0x51a7;
let addedAt = 1796500000000;
for (const album of ALBUMS) {
  const coverBuffer = await readFile(join(ROOT, 'public', album.cover));
  for (let index = 0; index < album.tracks.length; index += 1) {
    const title = album.tracks[index];
    const trackNo = index + 1;
    seed += 991;
    const { left, right } = synthTrack(album.style, seed);
    const mp3 = encodeMp3(left, right);
    const id3 = buildId3v23({
      title,
      artist: album.artist,
      album: album.title,
      albumArtist: album.artist,
      trackNo,
      trackTotal: album.tracks.length,
      year: album.year,
      genre: album.genre,
      coverJpeg: coverBuffer,
    });
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const fileName = `${album.slug}-${String(trackNo).padStart(2, '0')}-${slug}.mp3`;
    await writeFile(join(MUSIC, fileName), Buffer.concat([id3, mp3]));
    addedAt += 44000;
    manifest.tracks.push({
      id: `fixture:${album.slug}-${String(trackNo).padStart(2, '0')}`,
      title,
      artist: album.artist,
      album: album.title,
      albumArtist: album.artist,
      genre: album.genre,
      year: album.year,
      trackNo,
      trackTotal: album.tracks.length,
      duration: DURATION,
      bitrate: BITRATE * 1000,
      audio: `music/${fileName}`,
      cover: album.cover,
      addedAt,
    });
    process.stdout.write(`  mp3  ${album.artist} — ${title}\n`);
  }
}

// One 24-bit / 96 kHz AIFF for lossless playback + Hi-Res badge checks.
const hiResCover = await readFile(join(ROOT, 'public', 'artwork/cover-05.jpg'));
const hiResId3 = buildId3v23({
  title: 'Ember',
  artist: 'Aurelia',
  album: 'Hi-Res Sessions',
  albumArtist: 'Aurelia',
  trackNo: 1,
  trackTotal: 1,
  year: 2026,
  genre: 'Ambient',
  coverJpeg: hiResCover,
});
const aiffName = '01 - Ember.aiff';
await writeFile(join(HIRES, aiffName), makeHiResAiff(hiResId3));
manifest.hires.push({
  id: 'fixture:hires-ember',
  title: 'Ember',
  artist: 'Aurelia',
  album: 'Hi-Res Sessions',
  albumArtist: 'Aurelia',
  genre: 'Ambient',
  year: 2026,
  trackNo: 1,
  duration: 6,
  bitsPerSample: 24,
  sampleRate: 96000,
  audio: `hires/${aiffName}`,
  cover: 'artwork/cover-05.jpg',
});
process.stdout.write('  aiff Ember (24 бит / 96 кГц)\n');

// One coverless MP3: exercises «Добавить обложку» and the fallback artwork.
await mkdir(join(OUT, 'no-cover'), { recursive: true });
const blankId3 = buildId3v23({
  title: 'Blank Canvas',
  artist: 'Mira Lane',
  album: 'Paper Rooms',
  albumArtist: 'Mira Lane',
  trackNo: 1,
  trackTotal: 1,
  year: 2026,
  genre: 'Ambient',
});
const blankTrack = synthTrack('rnb', 0x0b1a);
const blankMp3 = encodeMp3(blankTrack.left, blankTrack.right);
await writeFile(join(OUT, 'no-cover', 'blank-canvas.mp3'), Buffer.concat([blankId3, blankMp3]));
manifest.coverless = [
  {
    id: 'fixture:blank-canvas',
    title: 'Blank Canvas',
    artist: 'Mira Lane',
    album: 'Paper Rooms',
    albumArtist: 'Mira Lane',
    genre: 'Ambient',
    year: 2026,
    trackNo: 1,
    duration: DURATION,
    audio: 'no-cover/blank-canvas.mp3',
  },
];
await copyFile(join(__dirname, 'assets', 'custom-cover.jpg'), join(OUT, 'custom-cover.jpg'));
manifest.customCover = 'custom-cover.jpg';
process.stdout.write('  mp3  Mira Lane — Blank Canvas (без обложки)\n  jpg  custom-cover.jpg\n');

await writeFile(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
process.stdout.write(`\nГотово: ${manifest.tracks.length} MP3 + 1 AIFF → tests/fixtures\n`);
