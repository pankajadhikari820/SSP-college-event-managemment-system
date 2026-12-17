const MAX_WEBP_BYTES = 150 * 1024; // 150 KB

export interface CompressedWebpResult {
  base64Data: string;
  width: number;
  height: number;
  sizeBytes: number;
  previewDataUrl: string;
}

export async function compressImageToWebp(
  file: File,
  maxDimension = 1200,
): Promise<CompressedWebpResult> {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Only JPG, PNG, and WebP images are supported.');
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  let width = Math.max(1, Math.round(bitmap.width * scale));
  let height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  let quality = 0.86;
  let dataUrl = '';
  let sizeBytes = 0;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    dataUrl = canvas.toDataURL('image/webp', quality);
    const base64Part = dataUrl.split(',')[1] ?? '';
    sizeBytes = Math.ceil((base64Part.length * 3) / 4);

    if (sizeBytes <= MAX_WEBP_BYTES) {
      bitmap.close();
      return {
        base64Data: base64Part,
        width,
        height,
        sizeBytes,
        previewDataUrl: dataUrl,
      };
    }

    if (quality > 0.48) {
      quality -= 0.12;
    } else {
      width = Math.max(240, Math.round(width * 0.78));
      height = Math.max(240, Math.round(height * 0.78));
    }
  }

  bitmap.close();
  throw new Error('Unable to compress image below 150 KB. Choose a smaller photo.');
}
