import type { Crop, Size } from "~/lib/photo-crop";

/** The square in whole pixels, never past the picture's edge: a cropper refuses one that is. */
export function cropBox(image: Size, crop: Crop) {
  const side = Math.max(1, Math.min(Math.round(crop.size), image.width, image.height));
  const from = (at: number, length: number) => Math.min(Math.max(0, Math.round(at)), length - side);
  return { originX: from(crop.x, image.width), originY: from(crop.y, image.height), width: side, height: side };
}
