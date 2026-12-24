/**
 * Compresses receipt or selfie photos into a compact data URL strictly under
 * MAX_PROOF_PHOTO_LENGTH so Firestore documents stay fast and well within rules limits.
 */
export const MAX_PROOF_PHOTO_LENGTH = 44000;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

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
      // Fallback below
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
      reject(new Error('Could not read image. Choose JPG, PNG, or WebP.'));
    };
    img.src = objectUrl;
  });
}

export async function processProofPhoto(file: File): Promise<string> {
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

    const maxDims = [520, 420, 340, 260, 200];
    const qualities = [0.76, 0.64, 0.52, 0.4, 0.3];
    const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image compression unavailable on this browser.');

    for (const maxDim of maxDims) {
      const scale = Math.min(1, maxDim / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, width, height, 0, 0, targetW, targetH);

      for (const mime of formats) {
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL(mime, q);
          if (!dataUrl.startsWith(`data:${mime};base64,`)) continue;
          if (dataUrl.length <= MAX_PROOF_PHOTO_LENGTH) {
            return dataUrl;
          }
        }
      }
    }

    throw new Error('Could not compress this photo small enough. Try a closer shot.');
  } finally {
    decoded.cleanup();
  }
}
