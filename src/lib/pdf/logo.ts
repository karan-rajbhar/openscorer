import "server-only";
import { isUploadedHere } from "~/lib/firebase/storage";
import { MAX_IMAGE_PIXELS } from "~/lib/image-limits.mjs";
import { rasterType } from "~/lib/image-upload";

const WAIT_MS = 3000;

/**
 * A logo as a PNG: uploads are WebP, which pdfkit cannot draw. Null when
 * there is none or it cannot be had: the report has the side's letters then.
 * An SVG too: a few hundred bytes of one can ask for seconds of drawing, or
 * for a picture larger than the server's memory.
 * `side`: how many dots, enough for print where a crest is largest.
 */
export async function logoPng(url: string | null | undefined, side = 120): Promise<Buffer | null> {
  // Only a file of ours: the server opens no address that somebody typed.
  if (!url || !isUploadedHere(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!rasterType(bytes)) return null;
    // Next brings it along for its own pictures. Loaded only for a match that has a logo.
    const { default: sharp } = await import("sharp");
    return await sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS })
      .timeout({ seconds: WAIT_MS / 1000 })
      .resize(side, side, { fit: "contain", background: "#fff" })
      .flatten({ background: "#fff" })
      .png()
      .toBuffer();
  } catch (err) {
    console.error("A logo could not be read for a report:", err);
    return null;
  }
}
