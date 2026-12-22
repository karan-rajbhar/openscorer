import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BANNER_MAX_PX,
  cropPhoto,
  fitWithin,
  LOGO_MAX_PX,
  openPhoto,
  openSizeOf,
  outputTypeOf,
  PHOTO_PX,
  resizeImageFile,
  type DecodedImage,
  type ImageCodec,
} from "./image-resize";

const file = (type: string, bytes = 400_000, name = "crest.png") =>
  new File([new Uint8Array(bytes)], name, { type });

/**
 * A codec over a decoded size, recording what it is asked to encode; the
 * encoder answers with `outType` (a browser without a WebP encoder answers
 * PNG) and `outBytes`.
 */
function fakeCodec(
  size: { width: number; height: number },
  out: { type?: string; bytes?: number; fail?: "decode" | "encode" } = {},
) {
  const close = vi.fn();
  const encode = vi.fn(
    async (_img: DecodedImage, _w: number, _h: number, type: string) =>
      out.fail === "encode"
        ? null
        : new Blob([new Uint8Array(out.bytes ?? 20_000)], {
            type: out.type ?? type,
          }),
  );
  const decode = vi.fn(async () => {
    if (out.fail === "decode") throw new Error("cannot decode");
    return { ...size, source: {} as CanvasImageSource, close };
  });
  return {
    codec: { decode, encode } satisfies ImageCodec,
    decode,
    encode,
    close,
  };
}

describe("fitWithin", () => {
  it("scales the longest side down to the limit, keeping the ratio", () => {
    expect(fitWithin(2048, 1024, 512)).toEqual({ width: 512, height: 256 });
    expect(fitWithin(1000, 3000, 512)).toEqual({ width: 171, height: 512 });
    expect(fitWithin(4000, 1500, 1600)).toEqual({ width: 1600, height: 600 });
    expect(fitWithin(10_000, 2, 512)).toEqual({ width: 512, height: 1 });
  });

  it("leaves an image within the limit alone", () => {
    expect(fitWithin(512, 512, 512)).toBeNull();
    expect(fitWithin(300, 120, 512)).toBeNull();
  });
});

describe("openSizeOf", () => {
  it("keeps enough of any shape to zoom into, within what a phone can draw", () => {
    // A 12 megapixel phone photo.
    expect(openSizeOf({ width: 3024, height: 4032 })).toEqual({
      width: 1536,
      height: 2048,
    });
    // A panorama is bound by its long side.
    expect(openSizeOf({ width: 16_000, height: 2000 })).toEqual({
      width: 4096,
      height: 512,
    });
    // A small one is never blown up.
    expect(openSizeOf({ width: 300, height: 200 })).toEqual({
      width: 300,
      height: 200,
    });
  });
});

describe("outputTypeOf", () => {
  it("keeps an alpha channel for PNG and WebP and JPEG as JPEG", () => {
    expect(outputTypeOf("image/png")).toBe("image/webp");
    expect(outputTypeOf("image/webp")).toBe("image/webp");
    expect(outputTypeOf("image/jpeg")).toBe("image/jpeg");
  });

  it("leaves SVG, GIF and unknown types alone", () => {
    expect(outputTypeOf("image/svg+xml")).toBeNull();
    expect(outputTypeOf("image/gif")).toBeNull();
    expect(outputTypeOf("image/heic")).toBeNull();
    expect(outputTypeOf("")).toBeNull();
  });
});

describe("resizeImageFile", () => {
  it("scales a large logo to 512 px, transparency kept as WebP", async () => {
    const f = fakeCodec({ width: 3000, height: 1500 });
    const out = await resizeImageFile(file("image/png"), LOGO_MAX_PX, f.codec);
    expect(f.encode).toHaveBeenCalledWith(
      expect.anything(),
      512,
      256,
      "image/webp",
      expect.any(Number),
    );
    expect(out.type).toBe("image/webp");
    expect(out.name).toBe("crest.webp");
    expect(out.size).toBe(20_000);
    expect(f.close).toHaveBeenCalled();
  });

  it("keeps PNG where the browser cannot encode WebP", async () => {
    const f = fakeCodec({ width: 2000, height: 2000 }, { type: "image/png" });
    const out = await resizeImageFile(file("image/png"), LOGO_MAX_PX, f.codec);
    expect(out.type).toBe("image/png");
    expect(out.name).toBe("crest.png");
  });

  it("never turns a transparent image into JPEG", async () => {
    const f = fakeCodec({ width: 2000, height: 2000 }, { type: "image/jpeg" });
    const original = file("image/webp", 400_000, "crest.webp");
    expect(await resizeImageFile(original, LOGO_MAX_PX, f.codec)).toBe(
      original,
    );
  });

  it("keeps a photo as JPEG and scales a banner to 1600 px", async () => {
    const f = fakeCodec({ width: 4000, height: 1500 });
    const out = await resizeImageFile(
      file("image/jpeg", 3_000_000, "banner.jpeg"),
      BANNER_MAX_PX,
      f.codec,
    );
    expect(f.encode).toHaveBeenCalledWith(
      expect.anything(),
      1600,
      600,
      "image/jpeg",
      expect.any(Number),
    );
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("banner.jpg");
  });
});

describe("resizeImageFile compresses what is small in pixels already", () => {
  it("a heavy logo, at its own size", async () => {
    const f = fakeCodec({ width: 480, height: 300 });
    const out = await resizeImageFile(
      file("image/png", 900_000),
      LOGO_MAX_PX,
      f.codec,
    );
    expect(f.encode).toHaveBeenCalledWith(
      expect.anything(),
      480,
      300,
      "image/webp",
      expect.any(Number),
    );
    expect(out).toMatchObject({
      type: "image/webp",
      name: "crest.webp",
      size: 20_000,
    });
  });

  it("a photo always, as the original names the place it was taken", async () => {
    const original = file("image/jpeg", 15_000, "ground.jpg");
    const f = fakeCodec({ width: 480, height: 300 }, { bytes: 20_000 });
    const out = await resizeImageFile(original, LOGO_MAX_PX, f.codec);
    expect(out).not.toBe(original);
    expect(out).toMatchObject({ type: "image/jpeg", size: 20_000 });
  });
});

describe("resizeImageFile passes the original through", () => {
  it("for SVG, without decoding it", async () => {
    const f = fakeCodec({ width: 4000, height: 4000 });
    const svg = file("image/svg+xml", 5_000, "crest.svg");
    expect(await resizeImageFile(svg, LOGO_MAX_PX, f.codec)).toBe(svg);
    expect(f.decode).not.toHaveBeenCalled();
  });

  it("for a small one that compressing would hardly shrink", async () => {
    // Drawn again it only loses detail.
    const f = fakeCodec({ width: 480, height: 300 }, { bytes: 340_000 });
    const small = file("image/png", 400_000);
    expect(await resizeImageFile(small, LOGO_MAX_PX, f.codec)).toBe(small);
    expect(f.close).toHaveBeenCalled();
  });

  it("for a small animated one, which drawing would stop", async () => {
    for (const [type, chunk] of [
      ["image/webp", "RIFF\0\0\0\0WEBPVP8X\0\0\0\0ANIM"],
      ["image/png", "\x89PNG\r\n\x1a\nIHDR\0\0\0\0acTL"],
    ] as const) {
      const f = fakeCodec({ width: 480, height: 300 });
      const moving = new File([chunk, new Uint8Array(400_000)], "crest", {
        type,
      });
      expect(await resizeImageFile(moving, LOGO_MAX_PX, f.codec)).toBe(moving);
    }
  });

  it("when the image cannot be decoded", async () => {
    const f = fakeCodec({ width: 0, height: 0 }, { fail: "decode" });
    // e.g. HEIC labelled as JPEG by the picker, on a browser without HEIC.
    const original = file("image/jpeg", 2_000_000, "IMG_0001.jpg");
    expect(await resizeImageFile(original, LOGO_MAX_PX, f.codec)).toBe(
      original,
    );
  });

  it("when encoding fails or saves nothing", async () => {
    const original = file("image/png", 30_000);
    const failing = fakeCodec(
      { width: 2000, height: 2000 },
      { fail: "encode" },
    );
    expect(await resizeImageFile(original, LOGO_MAX_PX, failing.codec)).toBe(
      original,
    );
    const bigger = fakeCodec({ width: 2000, height: 2000 }, { bytes: 40_000 });
    expect(await resizeImageFile(original, LOGO_MAX_PX, bigger.codec)).toBe(
      original,
    );
  });
});

describe("a player's photo", () => {
  const drawImage = vi.fn();
  const sizes: [number, number][] = [];
  let picture = { width: 3000, height: 4000 };

  beforeEach(() => {
    drawImage.mockClear();
    sizes.length = 0;
    picture = { width: 3000, height: 4000 };
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ ...picture, close: vi.fn() })),
    );
    URL.createObjectURL = vi.fn(() => "blob:open");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      function (this: HTMLCanvasElement, done, type) {
        sizes.push([this.width, this.height]);
        done(new Blob(["drawn"], { type }));
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Where in the picture was drawn from, and to: x, y, width, height. */
  const drawn = () => drawImage.mock.calls[0]!.slice(1) as number[];

  it("is drawn afresh, whole, never the phone's own file", async () => {
    const original = file("image/jpeg", 100, "IMG_1234.jpg");
    const open = await openPhoto(original);
    expect(drawn()).toEqual([0, 0, 1536, 2048]);
    expect(open).toMatchObject({ width: 1536, height: 2048, url: "blob:open" });
    expect(open!.blob).not.toBe(original);
    expect(await open!.blob.text()).toBe("drawn");
  });

  it("is saved as the square chosen, at most the size kept", async () => {
    const blob = new Blob(["open"]);
    const photo = { blob, url: "blob:open", width: 1536, height: 2048 };
    const crop = { x: 100, y: 200, size: 900 };
    const saved = await cropPhoto(photo, crop);
    // The picture so that the chosen square covers the canvas.
    const by = PHOTO_PX / 900;
    expect(drawn().map((n) => Math.round(n))).toEqual(
      [-100 * by, -200 * by, picture.width * by, picture.height * by].map((n) =>
        Math.round(n),
      ),
    );
    expect(saved).toMatchObject({ name: "photo.jpg", type: "image/jpeg" });
    expect(await saved!.text()).toBe("drawn");
    // Fewer pixels are not blown up.
    await cropPhoto(photo, { ...crop, size: 180.4 });
    expect(sizes).toEqual([
      [PHOTO_PX, PHOTO_PX],
      [180, 180],
    ]);
  });

  it("may be shown whole when it is a team's, see-through where it was", async () => {
    const png = await openPhoto(file("image/png", 100), { logo: true });
    expect(png).toMatchObject({ whole: true, onWhite: false });
    expect(png!.blob.type).toBe("image/webp");
    const saved = await cropPhoto(
      { ...png!, width: 1536, height: 2048 },
      { x: -256, y: 0, size: 2048 },
    );
    expect(saved).toMatchObject({ name: "photo.webp", type: "image/webp" });
    // A JPEG has no see-through parts: its empty edge is white, and said so.
    expect(
      await openPhoto(file("image/jpeg", 100), { logo: true }),
    ).toMatchObject({ whole: true, onWhite: true });
    // A player's photo is a JPEG whatever was chosen, and fills its square.
    const player = await openPhoto(file("image/png", 100));
    expect(player!.blob.type).toBe("image/jpeg");
    expect(player!.whole).toBeUndefined();
  });

  it("is refused when the browser cannot read or draw it", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(null),
    );
    expect(await openPhoto(file("image/jpeg", 10))).toBeNull();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => Promise.reject(new Error("not a picture"))),
    );
    expect(await openPhoto(file("image/jpeg", 10))).toBeNull();
  });
});
