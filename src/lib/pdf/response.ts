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

/** Why there is no report, in one plain line. */
export const noReport = (why: string, status: 404 | 503): Response =>
  new Response(why, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export const TRY_AGAIN = "The report could not be made. Try again in a moment.";
