const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 1000;
const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/bmp',
]);

export interface PreparedCover {
  blob: Blob;
  width: number;
  height: number;
}

function loadImageElement(source: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось открыть изображение. Попробуйте JPG, PNG или WebP.'));
    };
    image.src = url;
  });
}

/**
 * Turns any raster image into a square 1000 px JPEG cover: center crop, dark
 * backdrop for transparent PNGs, high-quality downscale. The original file is
 * never modified — only the stored cover blob changes.
 */
export async function prepareCustomCover(file: File): Promise<PreparedCover> {
  if (!ACCEPTED_TYPES.has(file.type) && !/\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name)) {
    throw new Error('Поддерживаются изображения JPG, PNG, WebP, AVIF, GIF и BMP.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Картинка слишком большая — выберите файл до 20 МБ.');
  }

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file);
  } catch {
    source = await loadImageElement(file);
  }
  const sourceWidth = 'width' in source ? source.width : 0;
  const sourceHeight = 'height' in source ? source.height : 0;
  if (!sourceWidth || !sourceHeight) {
    if ('close' in source) source.close();
    throw new Error('Не удалось определить размер изображения.');
  }

  const side = Math.min(sourceWidth, sourceHeight);
  const target = Math.min(MAX_SIDE, side);
  const sx = Math.round((sourceWidth - side) / 2);
  const sy = Math.round((sourceHeight - side) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = target;
  canvas.height = target;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    if ('close' in source) source.close();
    throw new Error('Браузер не поддерживает обработку изображений.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0b0709';
  ctx.fillRect(0, 0, target, target);
  ctx.drawImage(source, sx, sy, side, side, 0, 0, target, target);
  if ('close' in source) source.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Не удалось сохранить обложку. Попробуйте другое изображение.'));
      },
      'image/jpeg',
      0.92,
    );
  });
  return { blob, width: target, height: target };
}
