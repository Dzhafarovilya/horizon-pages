import { EQ_FREQUENCIES } from './equalizer';

/**
 * Web Audio equalizer graph. The HTMLAudioElement is routed through a preamp
 * and ten biquad filters (low shelf → 8 × peaking → high shelf). Processing is
 * done in 32-bit float; the source file is never re-encoded and the EQ works
 * for every supported codec, including FLAC / WAV / AIFF.
 */

let context: AudioContext | null = null;
let sourceNode: MediaElementAudioSourceNode | null = null;
let preampNode: GainNode | null = null;
let filters: BiquadFilterNode[] = [];
let failed = false;

const Q_VALUES = [0.8, 0.9, 1.0, 1.1, 1.2, 1.2, 1.2, 1.1, 1.0, 0.9];
const SMOOTHING = 0.035;

export function isEqualizerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof window.AudioContext !== 'undefined' || typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined';
}

export function ensureAudioGraph(audio: HTMLAudioElement): boolean {
  if (context) return true;
  if (failed) return false;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      failed = true;
      return false;
    }
    const ctx = new Ctor({ latencyHint: 'playback' });
    context = ctx;
    sourceNode = ctx.createMediaElementSource(audio);
    preampNode = ctx.createGain();
    preampNode.gain.value = 1;
    filters = EQ_FREQUENCIES.map((frequency, index) => {
      const filter = ctx.createBiquadFilter();
      filter.type = index === 0 ? 'lowshelf' : index === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = Q_VALUES[index] ?? 1;
      filter.gain.value = 0;
      return filter;
    });

    let node: AudioNode = sourceNode;
    node.connect(preampNode);
    node = preampNode;
    for (const filter of filters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(ctx.destination);
    return true;
  } catch (error) {
    console.warn('Horizon: не удалось включить эквалайзер, звук идёт напрямую', error);
    failed = true;
    try {
      void context?.close();
    } catch {
      // ignore
    }
    context = null;
    sourceNode = null;
    preampNode = null;
    filters = [];
    return false;
  }
}

export function resumeAudioGraph(): void {
  if (!context) return;
  if (context.state !== 'running') {
    void context.resume().catch(() => undefined);
  }
}

export function updateAudioGraph(bands: number[], preampDb: number, enabled: boolean): void {
  if (!context || !preampNode) return;
  const now = context.currentTime;
  const linearPreamp = enabled ? 10 ** (preampDb / 20) : 1;
  preampNode.gain.setTargetAtTime(linearPreamp, now, SMOOTHING);
  filters.forEach((filter, index) => {
    const gain = enabled ? bands[index] ?? 0 : 0;
    filter.gain.setTargetAtTime(gain, now, SMOOTHING);
  });
}

export function getAudioGraphState(): { ready: boolean; state: string | null } {
  return { ready: !!context, state: context?.state ?? null };
}
