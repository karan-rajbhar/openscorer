import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "~/lib/firebase/server";
import { cachedBriefly } from "~/lib/metadata-cache";
import { loadOverlayTables } from "~/lib/overlay/load-tables";

/**
 * GET /api/overlay/match/{matchId}/tables: the tournament's table, leaders
 * and next match for the match's stream, which shows them by itself (public:
 * the tournament's page shows them to everybody). `{ snapshots: {} }` for a
 * match of no tournament. Kept for a minute here and on the way, so that
 * many streams of one match cost one read.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };
const A_MINUTE = { "Cache-Control": "public, max-age=60, s-maxage=60" };

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await params;
  try {
    const found = UUID.test(matchId)
      ? await cachedBriefly(`overlay-tables:${matchId}`, async () =>
          loadOverlayTables(await createServerClient(), matchId),
        )
      : null;
    if (!found) {
      return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ snapshots: found.snapshots }, { headers: A_MINUTE });
  } catch (err) {
    console.error("overlay tables failed:", err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
