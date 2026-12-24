import "server-only";
import QRCode from "qrcode";

/**
 * A link as a code to scan, for the phone apps: they draw it, but have
 * nothing that works it out. Each row of its squares, "1" for a dark one.
 */
export async function getLinkCode(
  link: string,
): Promise<{ data: string[]; error: null } | { data: null; error: string }> {
  if (typeof link !== "string" || !/^https?:\/\/\S{1,290}$/.test(link)) {
    return { data: null, error: "Something went wrong. Try again" };
  }
  const { size, data } = QRCode.create(link, {
    errorCorrectionLevel: "M",
  }).modules;
  const squares = Array.from(data, Number).join("");
  const rows = Array.from({ length: size }, (_, y) =>
    squares.slice(y * size, (y + 1) * size),
  );
  return { data: rows, error: null };
}
