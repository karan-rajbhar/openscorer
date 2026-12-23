import { NextResponse, type NextRequest } from "next/server";
import { isJsonRequest, readCapped } from "~/lib/api-request";
import { fromWire } from "~/lib/app-api/wire";
import { bearerToken } from "~/lib/bearer-token";
import { appAction } from "../../actions";

/**
 * POST /api/app/{area}/{name}: a phone app calls one of the website's server
 * actions (`../../actions`). `{ args: [...] }` in (`~/lib/app-api/wire`),
 * `{ result }` out: whatever the action returns, its own "you may not" or
 * "try again" too. Who is asking is the token in the `Authorization` header;
 * without one the action runs for nobody, as for a visitor of the site.
 */

const NO_STORE = { "Cache-Control": "no-store" };
/** The longest list of arguments is a squad of players: well under this. */
const MAX_BODY_BYTES = 256 * 1024;

const refuse = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

/** Where an action sends the browser when done (`redirect()`), or null. */
function redirectOf(err: unknown): string | null {
  const digest = (err as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT;")) {
    return null;
  }
  return digest.split(";")[2] ?? null;
}

async function sentArgs(
  request: NextRequest,
): Promise<unknown[] | NextResponse> {
  // A browser cannot send this from another site: JSON needs a preflight,
  // which is not answered. Nor is its cookie of any use here without one.
  if (!isJsonRequest(request)) return refuse(415, "unsupported_media_type");
  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) return refuse(413, "too_large");
  try {
    const body = JSON.parse(raw) as { args?: unknown } | null;
    return fromWire(body?.args ?? []) ?? refuse(400, "bad_arguments");
  } catch {
    return refuse(400, "invalid_json");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ area: string; name: string }> },
) {
  const authorization = request.headers.get("authorization");
  // Said to be somebody, but not in a way we read: not quietly nobody.
  if (authorization !== null && !bearerToken(authorization)) {
    return refuse(401, "not_authenticated");
  }
  // The site itself has its actions; its cookie does not work here.
  if (authorization === null && request.headers.has("cookie")) {
    return refuse(403, "app_only");
  }
  const { area, name } = await context.params;
  const action = appAction(area, name);
  if (!action) return refuse(404, "unknown_action");
  const args = await sentArgs(request);
  if (args instanceof NextResponse) return args;
  try {
    const result = await action(...args);
    return NextResponse.json({ result: result ?? null }, { headers: NO_STORE });
  } catch (err) {
    const redirect = redirectOf(err);
    if (redirect) {
      return NextResponse.json({ redirect }, { headers: NO_STORE });
    }
    console.error(`app action ${area}/${name} failed:`, err);
    return refuse(500, "server_error");
  }
}
