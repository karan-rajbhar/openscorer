import { NextResponse } from "next/server";
import { readMyPlayers } from "~/lib/firebase/my-players-read";
import { createServerClient } from "~/lib/firebase/server";

/**
 * GET /api/players/mine: the people the signed-in user's teams are made of
 * (`~/lib/my-players`), offered in every "add a player" box before anything
 * is typed. A stable URL, like the search, so a scoring screen left open
 * across a deploy can still ask. Names and usernames only.
 */

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to see your players" },
      { status: 401, headers: NO_STORE },
    );
  }
  const { data, error } = await readMyPlayers(db, user.id);
  if (error || !data) {
    console.error("Error reading the user's players:", error);
    return NextResponse.json(
      { error: "Your players could not be read" },
      { status: 500, headers: NO_STORE },
    );
  }
  return NextResponse.json({ players: data }, { headers: NO_STORE });
}
