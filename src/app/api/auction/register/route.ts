import {
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
} from "~/lib/auction/types";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isJsonRequest, isSameOrigin, readCapped } from "~/lib/api-request";
import { submitRegistration } from "~/lib/auction/store";
import { AuctionError } from "~/lib/auction/types";
import { serverDataSource } from "~/lib/firebase/server-ds";
import { RateLimiter } from "~/lib/overlay/rate-limit";

/**
 * POST /api/auction/register: a player puts their name forward for a
 * tournament's auction, from the public form
 * (`/tournaments/{id}/auction/register`). Sign-in is by invite, so this is
 * the one write a signed-out visitor can make, and it is kept narrow: a
 * same-origin JSON body of at most 2 KiB with a checked shape, a honeypot
 * and a rate limit, all before the first read. What it stores is a request
 * that waits for an organiser (`submitRegistration`): no account, no
 * profile and no contact details. The answer says only that it was taken,
 * and nothing that was typed is logged.
 */

const MAX_BODY_BYTES = 2 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

const WINDOW_MS = 60_000;
/**
 * Registrations a minute from one address. A hall behind one Wi-Fi is one,
 * and everybody in it taps the link as it comes into the group.
 */
const PER_ADDRESS = 20;
/**
 * Registrations a minute from everyone, per server instance. The address
 * is the first hop of `X-Forwarded-For`, which the sender can write, so
 * this is the limit that holds against a script.
 */
const PER_INSTANCE = 30;
const EVERYONE = "everyone";
const byAddress = new RateLimiter(PER_ADDRESS, WINDOW_MS, 5_000);
const byInstance = new RateLimiter(PER_INSTANCE, WINDOW_MS);

/** One of the form's choices; the store keeps only values it knows. */
const choice = z.string().max(40).nullish();

const registrationSchema = z.object({
  // Part of a document path: no "/".
  auctionId: z.string().regex(/^[\w-]{1,128}$/),
  // At least two characters, as the store asks: refused here, it costs no read.
  name: z.string().trim().min(2).max(MAX_REGISTRATION_NAME),
  role: choice,
  batting_hand: choice,
  bowling_style: choice,
  note: z.string().trim().max(MAX_REGISTRATION_NOTE).nullish(),
  // The honeypot: a field no person sees.
  website: z.string().nullish(),
});

function fail(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { ...NO_STORE, ...headers } },
  );
}

const taken = () => NextResponse.json({ ok: true }, { headers: NO_STORE });

/** What to put right, by the first field that failed. */
function invalidMessage(error: z.ZodError): string {
  const field = error.issues[0]?.path[0];
  if (field === "name") {
    return `Enter your name, up to ${MAX_REGISTRATION_NAME} characters`;
  }
  if (field === "note") {
    return `Keep the note to ${MAX_REGISTRATION_NOTE} characters`;
  }
  return "This registration could not be read. Reload the page and try again";
}

/** Who is asking, for the rate limit: one shared key when nothing says. */
function addressOf(request: NextRequest): string {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first.slice(0, 64) : "unknown";
}

/**
 * An unexpected failure, for the log: its kind, its code and where it was
 * thrown. Never its text, which could quote what was typed.
 */
function failureOf(err: unknown) {
  if (!(err instanceof Error)) return { kind: typeof err };
  const at = (err.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 4)
    .map((line) => line.trim());
  return { kind: err.name, code: (err as { code?: unknown }).code, at };
}

type Registration = z.infer<typeof registrationSchema>;

/**
 * The request's checked body, or the answer to a request that has none.
 * Nothing is read from the database on the way.
 */
async function registrationIn(
  request: NextRequest,
): Promise<Registration | NextResponse> {
  if (!isSameOrigin(request)) {
    return fail(403, "bad_origin", "Cross-origin requests are not allowed");
  }
  if (!isJsonRequest(request)) {
    return fail(415, "unsupported_media_type", "Send application/json");
  }
  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) {
    return fail(413, "payload_too_large", "Registration too large");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, "invalid_json", "Body is not valid JSON");
  }
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalid_registration", invalidMessage(parsed.error));
  }
  return parsed.data;
}

export async function POST(request: NextRequest) {
  const checked = await registrationIn(request);
  if (checked instanceof NextResponse) return checked;
  const { auctionId, website, ...registration } = checked;
  // A script that fills every field is told what a person is, and no more.
  if (website?.trim()) return taken();

  // Before the first read: a refused request costs nothing.
  if (!byAddress.allow(addressOf(request)) || !byInstance.allow(EVERYONE)) {
    return fail(
      429,
      "rate_limited",
      "Too many registrations just now. Wait a minute and try again",
      { "Retry-After": String(WINDOW_MS / 1000) },
    );
  }

  try {
    await submitRegistration(serverDataSource(), auctionId, registration);
    return taken();
  } catch (err) {
    if (err instanceof AuctionError) {
      const code = err.code === "closed" ? "closed" : "refused";
      return fail(409, code, err.message);
    }
    console.error("auction registration failed:", failureOf(err));
    return fail(500, "internal", "Could not send your registration. Try again");
  }
}
