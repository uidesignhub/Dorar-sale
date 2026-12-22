/**
 * Processes any uploaded image file into a crisp, auto-fitted square avatar data URL.
 * - Uses `object-cover` center-crop (with slight upward bias on portrait photos so faces stay framed)
 * - Respects phone camera EXIF orientation when supported by the browser
 * - Compresses to WebP (fallback JPEG) strictly under `MAX_AVATAR_DATA_URL_LENGTH`
 */
export const MAX_AVATAR_DATA_URL_LENGTH = 42000;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement loader (e.g. older Safari or format quirks)
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read this image. Please choose a JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image is too large (max 15 MB).');
  }

  const decoded = await decodeImageFile(file);
  try {
    const { source, width, height } = decoded;
    if (!width || !height) {
      throw new Error('Invalid image dimensions.');
    }

    // Automatic cover-crop to a square so any aspect ratio fits cleanly with zero distortion
    const cropSize = Math.min(width, height);
    const sx = (width - cropSize) / 2;
    // Slight upward framing bias for portrait photos so heads/faces aren't cropped off
    const sy = height > width ? (height - cropSize) * 0.25 : 0;

    const sizes = [224, 192, 160, 128];
    const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
    const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process image on this browser.');
    }

    for (const targetSize of sizes) {
      canvas.width = targetSize;
      canvas.height = targetSize;
      ctx.clearRect(0, 0, targetSize, targetSize);
      // Clean white background behind transparent PNGs before encoding JPEG/WebP
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetSize, targetSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);

      for (const mime of formats) {
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL(mime, q);
          // Guard against browsers silently falling back to PNG when WebP unsupported
          if (!dataUrl.startsWith(`data:${mime};base64,`)) continue;
          if (dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) {
            return dataUrl;
          }
        }
      }
    }

    throw new Error('Could not compress this photo small enough. Try a simpler image.');
  } finally {
    decoded.cleanup();
  }
}
