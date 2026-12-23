import { NextResponse, type NextRequest } from "next/server";
import { isJsonRequest, isTrustedCaller, readCapped } from "~/lib/api-request";
import { commandRate } from "~/lib/auction/command-rate";
import { auctionMessage } from "~/lib/auction/errors";
import {
  MAX_COMMAND_BYTES,
  SUPPORTED_AUCTION_VERSIONS,
  type CommandFailure,
  type CommandOk,
} from "~/lib/auction/protocol";
import { parseCommandBody } from "~/lib/auction/schemas";
import { runCommand } from "~/lib/auction/store";
import { AuctionRefusal } from "~/lib/auction/types";
import { isTournamentOrganiser } from "~/lib/firebase/rpc/auth-helpers";
import { createServerClient } from "~/lib/firebase/server";
import { serverDataSource } from "~/lib/firebase/server-ds";

/**
 * POST /api/auction/command: one command for a tournament's auction, from
 * the auctioneer's screen or a team owner's phone (`~/lib/auction/protocol`).
 * Browsers cannot write the auction's documents (firestore.rules); this
 * route runs the command through the engine in a transaction
 * (`runCommand`), which decides who may do what: organisers everything,
 * owners a bid for their own team. Same-origin JSON with the session
 * cookie, like the replay and overlay routes.
 */

const NO_STORE = { "Cache-Control": "no-store" };

/** How long an answer to "is this person an organiser" is trusted. */
const ORGANISER_TTL_MS = 30_000;
const ORGANISER_CACHE_MAX = 2_000;
const organisers = new Map<string, { at: number; value: boolean }>();

/**
 * Whether `uid` organises the tournament. The check costs up to three
 * reads, and an auctioneer sends a command every few seconds, so the
 * answer is kept for half a minute per instance: someone who stops being
 * an organiser can act that much longer, no more.
 */
async function organises(tournamentId: string, uid: string): Promise<boolean> {
  const key = `${tournamentId}:${uid}`;
  const now = Date.now();
  const cached = organisers.get(key);
  if (cached && now - cached.at < ORGANISER_TTL_MS) return cached.value;
  const value = await isTournamentOrganiser(
    serverDataSource(),
    tournamentId,
    uid,
  );
  if (organisers.size >= ORGANISER_CACHE_MAX) organisers.clear();
  organisers.set(key, { at: now, value });
  return value;
}

function fail(
  status: number,
  code: string,
  message: string,
  extra: Partial<CommandFailure> = {},
) {
  const body: CommandFailure = { error: { code, message }, ...extra };
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isTrustedCaller(request)) {
    return fail(403, "bad_origin", "Cross-origin requests are not allowed");
  }
  if (!isJsonRequest(request)) {
    return fail(415, "unsupported_media_type", "Send application/json");
  }
  const raw = await readCapped(request, MAX_COMMAND_BYTES);
  if (raw === null) return fail(413, "payload_too_large", "Command too large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, "invalid_json", "Body is not valid JSON");
  }
  const parsed = parseCommandBody(body, SUPPORTED_AUCTION_VERSIONS);
  if (!parsed.ok) {
    return parsed.code === "unsupported_version"
      ? fail(400, parsed.code, "Reload the page to carry on", {
          supportedVersions: SUPPORTED_AUCTION_VERSIONS,
        })
      : fail(400, parsed.code, "Invalid command");
  }
  const { auctionId, command } = parsed;

  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return fail(401, "not_authenticated", "Sign in again");
    if (!commandRate.allow(user.id)) {
      return fail(429, "too_many", "Too many taps at once. Wait a moment");
    }
    const organiser = await organises(auctionId, user.id);
    const result = await runCommand(
      serverDataSource(),
      { uid: user.id, organiser },
      auctionId,
      command,
    );
    const ok: CommandOk = { ok: true, status: result.status };
    return NextResponse.json(ok, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof AuctionRefusal) {
      const status = err.code === "not_allowed" ? 403 : 409;
      return fail(status, err.code, auctionMessage(err.code));
    }
    console.error("auction command failed:", err);
    return fail(500, "internal", "Could not reach the auction. Try again");
  }
}
