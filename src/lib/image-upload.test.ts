import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { jpegOf, jpegSegment, pngOf, webpOf } from "~/test/pictures";
import { MAX_IMAGE_SIDE_PX } from "./image-limits.mjs";
import { BANNER_MAX_PX, LOGO_MAX_PX, PHOTO_PX } from "./image-resize";
import { checkImageUpload } from "./image-upload";

const RULES = { maxBytes: 1_000_000, tooLarge: "Too large", svg: false };
const check = (bytes: Uint8Array) => checkImageUpload(bytes, RULES);
const TOO_BIG = { ok: false, error: expect.stringMatching(/4096 pixels/) };
const UNREADABLE = { ok: false, error: expect.stringMatching(/could not be read/) };

/** A picture of each kind, by the size asked for. */
const KINDS: [string, (w: number, h: number) => Uint8Array][] = [
  ["PNG", pngOf],
  ["JPEG", jpegOf],
  ["progressive JPEG", (w, h) => jpegOf(w, h, { sof: 0xc2 })],
  ["WebP", webpOf],
  ["lossless WebP", (w, h) => webpOf(w, h, "VP8L")],
  ["WebP with transparency", (w, h) => webpOf(w, h, "VP8X")],
];

describe("checkImageUpload: a picture's size in pixels", () => {
  it.each(KINDS)("takes a %s up to the limit, either way up", (_, make) => {
    const max = MAX_IMAGE_SIDE_PX;
    for (const [w, h] of [[1, 1], [512, 512], [1600, 400], [max, max]] as const) {
      expect(check(make(w, h))).toMatchObject({ ok: true });
      expect(check(make(h, w))).toMatchObject({ ok: true });
    }
  });

  it.each(KINDS)("refuses a %s with more pixels, however few its bytes", (_, make) => {
    for (const [w, h] of [[MAX_IMAGE_SIDE_PX + 1, 10], [10, 12_000], [12_000, 12_000]] as const) {
      expect(check(make(w, h))).toEqual(TOO_BIG);
    }
  });

  it.each(KINDS)("refuses a %s whose size cannot be read", (_, make) => {
    const whole = make(300, 200);
    // Cut anywhere after the signature: never taken, never a crash.
    for (let length = 12; length < whole.length; length++) {
      const res = check(whole.slice(0, length));
      if (!res.ok) expect(res).toEqual(UNREADABLE);
      else expect(length).toBeGreaterThan(20);
    }
    expect(check(whole.slice(0, 16))).toEqual(UNREADABLE);
  });

  it("refuses a picture with no width or no height", () => {
    expect(check(pngOf(0, 10))).toEqual(UNREADABLE);
    // A JPEG may leave its height to the end of the file.
    expect(check(jpegOf(10, 0))).toEqual(UNREADABLE);
  });

  it("reads the photo's own size, not its preview's in the EXIF", () => {
    const preview = [...jpegOf(160, 120)];
    const before = jpegSegment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...preview]);
    expect(check(jpegOf(4000, 3000, { before }))).toMatchObject({ ok: true });
    expect(check(jpegOf(9000, 7000, { before }))).toEqual(TOO_BIG);
  });

  it("reads past the filler bytes some cameras write", () => {
    const before = [0xff, 0xff, ...jpegSegment(0xfe, [1, 2, 3]), 0x00, 0x11];
    expect(check(jpegOf(400, 300, { before }))).toMatchObject({ ok: true });
    expect(check(jpegOf(9000, 300, { before }))).toEqual(TOO_BIG);
  });

  it("refuses a JPEG whose picture data starts before its size", () => {
    const before = jpegSegment(0xda, [1, 1, 0, 0, 63, 0]);
    expect(check(jpegOf(400, 300, { before }))).toEqual(UNREADABLE);
  });

  it("refuses a PNG that does not start with its header", () => {
    const png = pngOf(10, 10);
    png.set([0x74, 0x45, 0x58, 0x74], 12); // tEXt
    expect(check(png)).toEqual(UNREADABLE);
  });
});

describe("the picture limit elsewhere", () => {
  it("leaves room for anything the browser sends", () => {
    expect(MAX_IMAGE_SIDE_PX).toBeGreaterThanOrEqual(
      2 * Math.max(BANNER_MAX_PX, LOGO_MAX_PX, PHOTO_PX),
    );
  });

  it("is the image service's too, for files stored before the check", () => {
    // Read, not imported: App Hosting replaces the config when it builds.
    const config = readFileSync("next.config.mjs", "utf8");
    expect(config).toMatch(/imgOptMaxInputPixels: MAX_IMAGE_PIXELS\b/);
  });
});
