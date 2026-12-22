/**
 * A picture's width and height from the header of a PNG, JPEG or WebP file,
 * without opening it: opening is what takes the memory. Null when the
 * header does not say, or is not where the format puts it.
 */

export interface ImageSize {
  width: number;
  height: number;
}

const tag = (view: DataView, at: number) =>
  String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

/** PNG: the first chunk is always IHDR, which starts with the size. */
function pngSize(view: DataView): ImageSize | null {
  if (tag(view, 12) !== "IHDR") return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The markers of a frame header (SOF), which holds the size. */
const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
/** Markers with nothing after them: restarts, TEM, a second start. */
const isBare = (marker: number) =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8);

/**
 * JPEG: segments, each a marker and a length, up to the frame header. A
 * segment is stepped over whole, so a small preview inside the EXIF is not
 * taken for the photo. Bytes between segments are skipped, as decoders do.
 */
function jpegSize(view: DataView): ImageSize | null {
  let at = 2;
  for (;;) {
    while (view.getUint8(at) !== 0xff) at++;
    while (view.getUint8(at) === 0xff) at++;
    const marker = view.getUint8(at++);
    if (isFrame(marker)) {
      return { width: view.getUint16(at + 5), height: view.getUint16(at + 3) };
    }
    // The picture's data (or its end) before any size.
    if (marker === 0xda || marker === 0xd9) return null;
    if (marker !== 0 && !isBare(marker)) at += view.getUint16(at);
  }
}

const uint24 = (view: DataView, at: number) =>
  view.getUint16(at, true) | (view.getUint8(at + 2) << 16);

/** WebP: lossy, lossless or extended, by its first chunk. */
function webpSize(view: DataView): ImageSize | null {
  switch (tag(view, 12)) {
    case "VP8 ":
      // The start code, then two sizes of 14 bits (the rest is scaling).
      if (view.getUint8(23) !== 0x9d || view.getUint16(24) !== 0x012a) {
        return null;
      }
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    case "VP8L": {
      if (view.getUint8(20) !== 0x2f) return null;
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { width: uint24(view, 24) + 1, height: uint24(view, 27) + 1 };
    default:
      return null;
  }
}

const READERS = {
  "image/png": pngSize,
  "image/jpeg": jpegSize,
  "image/webp": webpSize,
};

export function imageSizeOf(
  bytes: Uint8Array,
  type: keyof typeof READERS,
): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    const size = READERS[type](view);
    return size && size.width > 0 && size.height > 0 ? size : null;
  } catch {
    // The file ends before its size (a read past the end throws).
    return null;
  }
}
