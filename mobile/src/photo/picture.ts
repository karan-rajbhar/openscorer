import { ImageManipulator, SaveFormat, type ImageRef } from "expo-image-manipulator";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { fitWithin, LOGO_MAX_PX, PHOTO_PX } from "~/lib/image-resize";
import type { Crop, Size } from "~/lib/photo-crop";
import { cropBox, mustDraw, staysClear, type Opened } from "./crop-box";

/** The part that was chosen, ready to send. */
export interface Cut {
  uri: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: "image/jpeg" | "image/webp";
}

/** As large as positioning needs: a camera's 50 megapixels would fill the phone's memory. */
const OPEN_MAX_PX = 2048;

/** Turned the right way up, and made one kind of file whatever it was (HEIC too). A `logo` may be shown whole. */
export async function openPicture({ uri, width = 0, height = 0, mimeType }: Partial<Size> & { uri: string; mimeType?: string }, logo: boolean): Promise<Opened> {
  const clear = /(?:png|webp|gif)$/i.test(mimeType ?? uri);
  const work = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > OPEN_MAX_PX) {
    work.resize(width >= height ? { width: OPEN_MAX_PX } : { height: OPEN_MAX_PX });
  }
  const image = await work.renderAsync();
  const saved = await image.saveAsync(clear ? { format: SaveFormat.PNG } : { format: SaveFormat.JPEG, compress: 0.92 });
  return { uri: saved.uri, width: saved.width, height: saved.height, whole: logo, clear };
}

/**
 * Drawn afresh, so it no longer says where it was taken: these pictures are
 * public. `paper` holds the picture as it was placed, for what is not cut
 * but drawn (`mustDraw`).
 */
export async function cutPicture(picture: Opened, crop: Crop, paper: RefObject<ComponentRef<typeof View> | null>): Promise<Cut> {
  const box = cropBox(picture, crop);
  const drawn = mustDraw(picture, crop);
  const work = drawn ? ImageManipulator.manipulate(await captureRef(paper, { format: "png" })) : ImageManipulator.manipulate(picture.uri).crop(box);
  if (drawn || box.width > PHOTO_PX) work.resize({ width: PHOTO_PX, height: PHOTO_PX });
  return packed(await work.renderAsync(), staysClear(picture));
}

/** All of a sponsor's logo, made small: as wide or high as it is, and see-through where it was. */
export async function shrinkLogo(chosen: Parameters<typeof openPicture>[0]): Promise<Cut> {
  const picture = await openPicture(chosen, true);
  const work = ImageManipulator.manipulate(picture.uri);
  const smaller = fitWithin(picture.width, picture.height, LOGO_MAX_PX);
  if (smaller) work.resize(smaller);
  return packed(await work.renderAsync(), staysClear(picture));
}

async function packed(image: ImageRef, clear: boolean): Promise<Cut> {
  const saved = await image.saveAsync({ format: clear ? SaveFormat.WEBP : SaveFormat.JPEG, compress: clear ? 0.9 : 0.85, base64: true });
  if (!saved.base64) throw new Error("The cropped photo came back empty");
  return { uri: saved.uri, bytes: Uint8Array.from(atob(saved.base64), (c) => c.charCodeAt(0)), type: clear ? "image/webp" : "image/jpeg" };
}
