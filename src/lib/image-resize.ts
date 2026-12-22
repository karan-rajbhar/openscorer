/**
 * Compresses an image in the browser before it is uploaded, so a logo
 * shown at 32-96 px is not stored (and downloaded by every viewer) as a
 * multi-megabyte photo. This is for speed, not safety: a request can skip
 * the browser, so the server checks every file itself (`image-upload.ts`).
 *
 * - SVG (and any type it does not handle) is passed through untouched.
 * - Larger than it is shown: scaled down. Within that already: compressed
 *   at its own size when that saves enough to be worth drawing it again.
 * - PNG and WebP keep their transparency (encoded as WebP, or PNG where the
 *   browser cannot encode WebP); JPEG stays JPEG.
 * - A JPEG is always drawn afresh: a phone's original names the place it was
 *   taken, and these pictures are public.
 * - Anything that fails (a format the browser cannot decode, e.g. HEIC on
 *   some browsers) or comes out no smaller falls back to the original file.
 */

import type { Crop, Picture, Size } from "./photo-crop";

/** Longest side of a team or club logo (shown at 96 px at most). */
export const LOGO_MAX_PX = 512;
/** Longest side of a club banner (a full-width header). */
export const BANNER_MAX_PX = 1600;

/** Side of a square photo (the overlay shows a player's largest). */
export const PHOTO_PX = 512;

const JPEG_QUALITY = 0.85;
const WEBP_QUALITY = 0.9;

export interface DecodedImage {
  width: number;
  height: number;
  source: CanvasImageSource;
  close(): void;
}

/** Decoding and encoding, injectable for tests (jsdom has no canvas). */
export interface ImageCodec {
  decode(file: Blob): Promise<DecodedImage>;
  encode(
    image: DecodedImage,
    width: number,
    height: number,
    type: string,
    quality: number,
  ): Promise<Blob | null>;
}

/** The size to scale to so the longest side is `max`, or null if it fits. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } | null {
  if (width <= max && height <= max) return null;
  const scale = max / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** The type to encode `type` as, or null to leave such files alone. */
export function outputTypeOf(type: string): string | null {
  if (type === "image/jpeg") return "image/jpeg";
  // WebP keeps the alpha channel; browsers that cannot encode it return
  // PNG, which keeps it too.
  if (type === "image/png" || type === "image/webp") return "image/webp";
  return null;
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function renamed(name: string, type: string): string {
  const ext = EXTENSIONS[type];
  if (!ext) return name;
  const base = name.replace(/\.[^./]+$/, "") || "image";
  return `${base}.${ext}`;
}

async function decodeInBrowser(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      source: img,
      close: () => undefined,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodeInBrowser(
  image: DecodedImage,
  width: number,
  height: number,
  type: string,
  quality: number,
): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image.source, 0, 0, width, height);
    return canvas.convertToBlob({ type, quality });
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export const browserImageCodec: ImageCodec = {
  decode: decodeInBrowser,
  encode: encodeInBrowser,
};

/**
 * The encoded image as the file to upload, or null to keep `original`: no
 * output, a type it cannot name, transparency lost to JPEG, or more than
 * `maxBytes`.
 */
function encodedFile(
  original: File,
  requested: string,
  blob: Blob | null,
  maxBytes: number,
): File | null {
  if (!blob) return null;
  // A browser without the requested encoder returns PNG instead.
  const type = blob.type || requested;
  const dropsAlpha = requested !== "image/jpeg" && type === "image/jpeg";
  if (!EXTENSIONS[type] || dropsAlpha || blob.size > maxBytes) return null;
  return new File([blob], renamed(original.name, type), {
    type,
    lastModified: original.lastModified,
  });
}

/**
 * The most a PNG or WebP kept at its own size may still weigh, of the
 * original: drawing it again costs a little detail, so it has to pay.
 */
const WORTH_REDRAWING = 0.8;

/** An animated WebP or PNG: drawn again, only its first frame is left. */
async function isAnimated(file: Blob): Promise<boolean> {
  const head = await file.slice(0, 16_384).arrayBuffer();
  return /ANIM|acTL/.test(new TextDecoder("latin1").decode(head));
}

/** How heavy the encoded copy may be and still be the one sent. */
async function heaviestWorthSending(
  file: File,
  type: string,
  scaled: boolean,
): Promise<number> {
  if (type === "image/jpeg") return Infinity;
  if (scaled) return file.size - 1;
  return (await isAnimated(file)) ? -1 : file.size * WORTH_REDRAWING;
}

/**
 * `file` compressed, its longest side at most `maxPx`; or `file` itself
 * when it is not a raster type this handles, cannot be decoded or would
 * not get (enough) smaller. See the top of this file.
 */
export async function resizeImageFile(
  file: File,
  maxPx: number,
  codec: ImageCodec = browserImageCodec,
): Promise<File> {
  const type = outputTypeOf(file.type);
  if (!type) return file;
  let image: DecodedImage | null = null;
  try {
    image = await codec.decode(file);
    const smaller = fitWithin(image.width, image.height, maxPx);
    const { width, height } = smaller ?? image;
    const quality = type === "image/jpeg" ? JPEG_QUALITY : WEBP_QUALITY;
    const blob = await codec.encode(image, width, height, type, quality);
    const most = await heaviestWorthSending(file, type, !!smaller);
    return encodedFile(file, type, blob, most) ?? file;
  } catch {
    return file;
  } finally {
    image?.close();
  }
}

/**
 * A photo being positioned is held at most this large: enough for a sharp
 * `PHOTO_PX` square when zoomed in, and small enough for a phone to move.
 */
const OPEN_SHORT_PX = 1536;
const OPEN_LONG_PX = 4096;

/** A picture the browser has read, ready to be positioned (`cropPhoto`). */
export interface OpenPhoto extends Picture {
  blob: Blob;
  /** For an <img>; `URL.revokeObjectURL` it when done. */
  url: string;
  /** What is saved is a JPEG: an empty edge comes out white. */
  onWhite?: boolean;
}

/**
 * `image` drawn as `scale` times its size with its corner at (`x`, `y`), in
 * a picture of `width` x `height`. A JPEG has no see-through parts: white
 * goes under it.
 */
async function draw(
  image: DecodedImage,
  { x, y, scale }: { x: number; y: number; scale: Size },
  { width, height }: Size,
  type: string,
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image.source,
    x,
    y,
    image.width * scale.width,
    image.height * scale.height,
  );
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The size a picture is held at while it is positioned. */
export function openSizeOf({ width, height }: Size): Size {
  const scale = Math.min(
    1,
    OPEN_SHORT_PX / Math.min(width, height),
    OPEN_LONG_PX / Math.max(width, height),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Reads the picture someone chose, upright and at a workable size. What is
 * positioned is this copy, so the photo saved is exactly the one shown.
 * Null when the browser cannot read the picture. `logo`: a team's, which may
 * be shown whole and keeps its see-through parts.
 */
export async function openPhoto(
  file: Blob,
  { logo = false }: { logo?: boolean } = {},
): Promise<OpenPhoto | null> {
  let image: DecodedImage | null = null;
  try {
    image = await decodeInBrowser(file);
    if (image.width < 1 || image.height < 1) return null;
    const size = openSizeOf(image);
    const scale = {
      width: size.width / image.width,
      height: size.height / image.height,
    };
    const type = (logo && outputTypeOf(file.type)) || "image/jpeg";
    const blob = await draw(image, { x: 0, y: 0, scale }, size, type, 0.92);
    return (
      blob && {
        ...size,
        ...(logo && { whole: true, onWhite: type === "image/jpeg" }),
        blob,
        url: URL.createObjectURL(blob),
      }
    );
  } catch {
    return null;
  } finally {
    image?.close();
  }
}

/**
 * The photo to upload: the square that was chosen, at most `PHOTO_PX` a
 * side. Always encoded afresh, unlike `resizeImageFile`: a phone's original
 * names the place it was taken, and photos are public.
 */
export async function cropPhoto(
  photo: OpenPhoto,
  crop: Crop,
): Promise<File | null> {
  let image: DecodedImage | null = null;
  try {
    image = await decodeInBrowser(photo.blob);
    const px = Math.max(1, Math.min(Math.round(crop.size), PHOTO_PX));
    const by = px / crop.size;
    const type = outputTypeOf(photo.blob.type) ?? "image/jpeg";
    const blob = await draw(
      image,
      {
        x: -crop.x * by,
        y: -crop.y * by,
        scale: { width: by, height: by },
      },
      { width: px, height: px },
      type,
      type === "image/jpeg" ? JPEG_QUALITY : WEBP_QUALITY,
    );
    if (!blob) return null;
    // A browser without the encoder asked for gives a PNG.
    const made = blob.type || type;
    return new File([blob], `photo.${EXTENSIONS[made] ?? "jpg"}`, {
      type: made,
    });
  } catch {
    return null;
  } finally {
    image?.close();
  }
}
