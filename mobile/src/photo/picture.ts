import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PHOTO_PX } from "~/lib/image-resize";
import type { Crop, Size } from "~/lib/photo-crop";
import { cropBox } from "./crop-box";

/** A picture on the phone, the right way up. */
export interface Opened extends Size {
  uri: string;
}

/** The part that was chosen, ready to send. */
export interface Cut {
  uri: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: "image/jpeg";
}

/** As large as positioning needs: a camera's 50 megapixels would fill the phone's memory. */
const OPEN_MAX_PX = 2048;

/** Turned the right way up, and made one kind of file whatever it was (HEIC too). */
export async function openPicture(uri: string, size?: Partial<Size>): Promise<Opened> {
  const { width = 0, height = 0 } = size ?? {};
  const work = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > OPEN_MAX_PX) {
    work.resize(width >= height ? { width: OPEN_MAX_PX } : { height: OPEN_MAX_PX });
  }
  const image = await work.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Drawn afresh, so it no longer says where it was taken: these pictures are public. */
export async function cutPicture(picture: Opened, crop: Crop): Promise<Cut> {
  const box = cropBox(picture, crop);
  const work = ImageManipulator.manipulate(picture.uri).crop(box);
  if (box.width > PHOTO_PX) work.resize({ width: PHOTO_PX, height: PHOTO_PX });
  const image = await work.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!saved.base64) throw new Error("The cropped photo came back empty");
  return { uri: saved.uri, bytes: Uint8Array.from(atob(saved.base64), (c) => c.charCodeAt(0)), type: "image/jpeg" };
}
