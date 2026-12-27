'use client';

/** Sides tried, the longest one in pixels, until the picture weighs little enough: all sharp enough for a logo, on a screen and printed. */
const SIDES = [1200, 800, 500, 300];

/** The browser's own reading of a picture file, turned the way the phone held it. */
async function open(file: File): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    return img;
  } catch {
    URL.revokeObjectURL(img.src);
    return null;
  }
}

/**
 * A picture too heavy to send (a phone's photo weighs several megabytes), drawn again smaller, or
 * null when the browser can't read it. What may be see-through stays PNG; a photo stays JPEG.
 */
export async function shrinkPicture(file: File, maxBytes: number): Promise<File | null> {
  const img = await open(file);
  if (!img) return null;
  try {
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    for (const side of SIDES) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
      if (blob && blob.size <= maxBytes) return new File([blob], file.name, { type });
    }
    return null;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
