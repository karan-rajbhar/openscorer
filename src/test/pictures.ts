/**
 * The first bytes of a picture of a given size, as each format writes them:
 * enough for the upload checks, which read the header and never the pixels.
 */

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be = (n: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) => (n >>> (8 * (bytes - 1 - i))) & 0xff);
const le = (n: number, bytes: number) => be(n, bytes).reverse();

export function pngOf(width: number, height: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...be(13, 4),
    ...ascii("IHDR"),
    ...be(width, 4),
    ...be(height, 4),
    ...[8, 6, 0, 0, 0],
    ...[0, 0, 0, 0],
  ]);
}

/** A JPEG segment: its marker, its length and `body`. */
export const jpegSegment = (marker: number, body: number[]) => [
  0xff,
  marker,
  ...be(body.length + 2, 2),
  ...body,
];

/** `before`: segments between the start and the frame (a camera's EXIF). */
export function jpegOf(
  width: number,
  height: number,
  { sof = 0xc0, before = [] as number[] } = {},
): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    ...[0xff, 0xd8],
    ...jpegSegment(0xe0, [...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...before,
    ...jpegSegment(sof, [8, ...be(height, 2), ...be(width, 2), 1, 1, 0x11, 0]),
  ]);
}

function riff(chunk: string, body: number[]): Uint8Array<ArrayBuffer> {
  const data = [...ascii("WEBP"), ...ascii(chunk), ...le(body.length, 4), ...body];
  return new Uint8Array([...ascii("RIFF"), ...le(data.length, 4), ...data]);
}

/** `kind`: lossy, lossless, or extended (transparency, EXIF, animation). */
export function webpOf(
  width: number,
  height: number,
  kind: "VP8 " | "VP8L" | "VP8X" = "VP8 ",
): Uint8Array<ArrayBuffer> {
  if (kind === "VP8 ") {
    return riff(kind, [
      ...[0x30, 0x01, 0x00],
      ...[0x9d, 0x01, 0x2a],
      ...le(width, 2),
      ...le(height, 2),
    ]);
  }
  if (kind === "VP8L") {
    const size = ((width - 1) | ((height - 1) << 14)) >>> 0;
    return riff(kind, [0x2f, ...le(size, 4), 0, 0, 0, 0, 0]);
  }
  return riff(kind, [0x10, 0, 0, 0, ...le(width - 1, 3), ...le(height - 1, 3)]);
}
