import type { Crop, Picture, Size } from "~/lib/photo-crop";

/** A picture on the phone, the right way up. */
export interface Opened extends Picture {
  uri: string;
  /** Parts of it may be see-through. */
  clear: boolean;
}

/** A logo stays see-through; under a photo, and around a logo that is not, it is white. */
export const staysClear = (picture: Omit<Opened, "uri">): boolean => picture.clear && picture.whole === true;

/** A cropper only cuts: an empty edge, or white under a picture, has to be drawn. */
export const mustDraw = (picture: Omit<Opened, "uri">, crop: Crop): boolean =>
  (picture.clear && !staysClear(picture)) || Math.round(crop.size) > Math.min(picture.width, picture.height);

/** The square in whole pixels, never past the picture's edge: a cropper refuses one that is. */
export function cropBox(image: Size, crop: Crop) {
  const side = Math.max(1, Math.min(Math.round(crop.size), image.width, image.height));
  const from = (at: number, length: number) => Math.min(Math.max(0, Math.round(at)), length - side);
  return { originX: from(crop.x, image.width), originY: from(crop.y, image.height), width: side, height: side };
}
