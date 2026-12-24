// @vitest-environment node
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logoPng } from "./logo";

vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/storage", () => ({ isUploadedHere: (url: string) => url.startsWith("https://ours/") }));

const sends = (body: Uint8Array | string) => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body as BodyInit))));
const red = { r: 200, g: 0, b: 0 };

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("a logo for a report", () => {
  it("is a small PNG of what was uploaded", async () => {
    sends(await sharp({ create: { width: 400, height: 200, channels: 3, background: red } }).webp().toBuffer());
    const png = (await logoPng("https://ours/logo.webp", 60))!;
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 60, height: 60 });
  });

  // In a few hundred bytes one can ask for seconds of work, or for a picture larger than the server's memory.
  it("is no drawing: the side's letters stand in its place", async () => {
    sends('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>');
    expect(await logoPng("https://ours/logo.svg")).toBeNull();
    // Nothing went wrong: it is not told as a mistake.
    expect(console.error).not.toHaveBeenCalled();
  });

  it("is never fetched from somebody else's address", async () => {
    sends("");
    expect(await logoPng("https://elsewhere/logo.png")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is left out when it cannot be read, and the report goes on", async () => {
    sends(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]));
    expect(await logoPng("https://ours/broken.png")).toBeNull();
    expect(console.error).toHaveBeenCalledOnce();
  });
});
