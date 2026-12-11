/**
 * Resizes and compresses a selected image file in the browser into a compact JPEG Data URL
 * suitable for storing directly in Firestore documents without requiring external image URLs.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1080,
  maxChars = 320000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG หรือ WebP)');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้องหรือเบราว์เซอร์ไม่รองรับ'));
    image.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
  }

  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxWidth) {
    targetHeight = Math.round((targetHeight * maxWidth) / targetWidth);
    targetWidth = maxWidth;
  }

  const qualities = [0.82, 0.7, 0.56, 0.44];
  let scale = 1;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const w = Math.max(120, Math.round(targetWidth * scale));
    const h = Math.max(80, Math.round(targetHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of qualities) {
      const output = canvas.toDataURL('image/jpeg', q);
      if (output.length <= maxChars) {
        return output;
      }
    }
    scale *= 0.72;
  }

  throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินไป กรุณาเลือกรูปที่เล็กลง');
}
