export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function readImageFileAsDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG หรือ WebP)');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

export async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('ไฟล์รูปภาพไม่ถูกต้องหรือเบราว์เซอร์ไม่รองรับ'));
    image.src = src;
  });
}

export async function rotateDataUrl90(src: string): Promise<string> {
  const img = await loadHtmlImage(src);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการหมุนรูปภาพ');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);

  return canvas.toDataURL('image/png');
}

export async function cropAndCompressImage(
  src: string,
  crop: CropRect,
  maxWidth = 1080,
  maxChars = 320000
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadHtmlImage(src);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y)));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.width)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.height)));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
  }

  let targetWidth = sw;
  let targetHeight = sh;

  if (targetWidth > maxWidth) {
    targetHeight = Math.round((targetHeight * maxWidth) / targetWidth);
    targetWidth = maxWidth;
  }

  const maxHeight = Math.round(maxWidth * 1.35);
  if (targetHeight > maxHeight) {
    targetWidth = Math.round((targetWidth * maxHeight) / targetHeight);
    targetHeight = maxHeight;
  }

  const qualities = [0.86, 0.74, 0.6, 0.46];
  let scale = 1;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const w = Math.max(80, Math.round(targetWidth * scale));
    const h = Math.max(80, Math.round(targetHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

    for (const q of qualities) {
      const output = canvas.toDataURL('image/jpeg', q);
      if (output.length <= maxChars) {
        return { dataUrl: output, width: w, height: h };
      }
    }
    scale *= 0.72;
  }

  throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินไป กรุณาครอปให้เล็กลงหรือเลือกภาพใหม่');
}

export async function cropImageToFile(
  src: string,
  crop: CropRect,
  originalFileName = 'gallery-photo.jpg',
  maxWidth = 1600
): Promise<{ file: File; previewDataUrl: string }> {
  const img = await loadHtmlImage(src);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y)));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.width)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.height)));

  let targetWidth = sw;
  let targetHeight = sh;

  if (targetWidth > maxWidth) {
    targetHeight = Math.round((targetHeight * maxWidth) / targetWidth);
    targetWidth = maxWidth;
  }
  const maxHeight = Math.round(maxWidth * 1.35);
  if (targetHeight > maxHeight) {
    targetWidth = Math.round((targetWidth * maxHeight) / targetHeight);
    targetHeight = maxHeight;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(80, targetWidth);
  canvas.height = Math.max(80, targetHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('ไม่สามารถสร้างไฟล์รูปภาพที่ครอปได้'));
      },
      'image/jpeg',
      0.9
    );
  });

  const baseName = originalFileName.replace(/\.[^.]+$/, '') || 'photo';
  const file = new File([blob], `${baseName}-cropped.jpg`, {
    type: 'image/jpeg',
  });
  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);

  return { file, previewDataUrl };
}

/**
 * Resizes and compresses a selected image file in the browser into a compact JPEG Data URL
 * suitable for storing directly in Firestore documents without requiring external image URLs.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1080,
  maxChars = 320000
): Promise<string> {
  const dataUrl = await readImageFileAsDataUrl(file);
  const img = await loadHtmlImage(dataUrl);
  const result = await cropAndCompressImage(
    dataUrl,
    {
      x: 0,
      y: 0,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    },
    maxWidth,
    maxChars
  );
  return result.dataUrl;
}
