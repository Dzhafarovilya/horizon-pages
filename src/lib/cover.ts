const COVER_MAX_SIZE = 720;

const PALETTES: Array<{ a: string; b: string; c: string; glow: string }> = [
  { a: '#7c1d36', b: '#c94a63', c: '#1b070e', glow: '#b63350' },
  { a: '#a32b46', b: '#4e1020', c: '#120508', glow: '#c23a56' },
  { a: '#6f2e48', b: '#b14a5e', c: '#15090f', glow: '#c7798b' },
  { a: '#5c1a2b', b: '#a8444c', c: '#100609', glow: '#cc5d5b' },
  { a: '#8f5d74', b: '#4d1c31', c: '#12080c', glow: '#b98a9d' },
  { a: '#371a29', b: '#8e2842', c: '#0c0608', glow: '#aa3652' },
  { a: '#b34058', b: '#651838', c: '#150810', glow: '#c3566d' },
  { a: '#7e3447', b: '#31101c', c: '#0d0507', glow: '#a34a5f' },
];

export interface CoverPalette {
  a: string;
  b: string;
  c: string;
  glow: string;
}

export function getCoverPalette(seed: string): CoverPalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTES[Math.abs(hash) % PALETTES.length];
}

export function paletteCssVars(seed: string): Record<string, string> {
  const palette = getCoverPalette(seed);
  return {
    '--cover-a': palette.a,
    '--cover-b': palette.b,
    '--cover-c': palette.c,
    '--cover-glow': palette.glow,
  };
}

export async function normalizeCover(blob: Blob): Promise<Blob | undefined> {
  try {
    if (typeof createImageBitmap !== 'function') {
      return blob.size <= 1_500_000 ? blob : undefined;
    }
    const bitmap = await createImageBitmap(blob);
    const largest = Math.max(bitmap.width, bitmap.height);
    if (!largest) return undefined;
    const scale = Math.min(1, COVER_MAX_SIZE / largest);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close?.();
      return blob;
    }
    ctx.fillStyle = '#0c100f';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const normalized = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.84);
    });
    return normalized ?? undefined;
  } catch {
    return blob.size <= 1_500_000 ? blob : undefined;
  }
}

export function revokeIfBlob(url: string | undefined): void {
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
}
