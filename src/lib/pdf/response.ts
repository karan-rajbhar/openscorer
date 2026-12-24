import "server-only";
import { SERVER_TIME_ZONE } from "~/lib/dates";

/** The zone a report says its times in: the one `?tz=` names, else the site's. */
export function zoneOf(request: Request): string {
  const asked = new URL(request.url).searchParams.get("tz") ?? "";
  // A place ("Asia/Kolkata"), not hours ("+05:30"): those are not the same all year.
  if (!/^[a-z]/i.test(asked)) return SERVER_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: asked });
    return asked;
  } catch {
    return SERVER_TIME_ZONE;
  }
}

/** A report as a file that opens in place. `plain`: its name for readers that know only ASCII. */
export function pdfResponse(bytes: Buffer, name: string, plain: string): Response {
  // RFC 5987, with the signs `encodeURIComponent` leaves as they are.
  const real = encodeURIComponent(name).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": `${bytes.length}`,
      "Content-Disposition": `inline; filename="${/^[ -~]+$/.test(name) ? name : plain}"; filename*=UTF-8''${real}`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

const plainLine = (words: string, status: number) => new Response(words, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

/** Why there is no report, in one plain line. */
export const noReport = (why: string): Response => plainLine(why, 404);

/**
 * How many are made at one time, the others wait for their turn. A report
 * takes the server's one processor for a quarter of a second: sixty at once,
 * when its link goes round in a group, held up every other request for ten.
 */
const AT_ONCE = 2;
let making = 0;
const waiting: (() => void)[] = [];

async function inLine<T>(make: () => Promise<T>): Promise<T> {
  if (making < AT_ONCE) making += 1;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await make();
  } finally {
    // The place goes straight to the next in line.
    const next = waiting.shift();
    if (next) next();
    else making -= 1;
  }
}

/** The way to a report: whatever fails while it is read or drawn, whoever asked gets one plain line that says so. */
export const reportRoute =
  (make: (id: string, request: Request) => Promise<Response>) =>
  async (request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> => {
    try {
      const { id } = await params;
      return await inLine(() => make(id, request));
    } catch (err) {
      console.error("A report could not be made:", err);
      return plainLine("The report could not be made. Try again in a moment.", 503);
    }
  };
