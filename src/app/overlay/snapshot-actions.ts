"use server";

/**
 * Data for the overlay's tournament cards, loaded by the control room
 * (signed in as someone who may produce the match's overlay) and sent to
 * the overlay inside a `SET_SNAPSHOTS` command. The stream reads the same by
 * itself (`~/lib/overlay/load-tables`, which does the reading for both).
 */

import type { OverlaySnapshots } from "~/components/overlay/types";
import { canProduceOverlay } from "~/lib/firebase/permissions";
import { createServerClient } from "~/lib/firebase/server";
import type { LeaderBoardKind } from "~/lib/overlay/snapshots";
import { loadOverlayTables } from "~/lib/overlay/load-tables";

type Result =
  | { data: OverlaySnapshots; error: null }
  | { data: null; error: string };

const MATCH_ID = /^[\w-]{1,128}$/;

export async function getOverlaySnapshots(
  matchId: string,
  board: LeaderBoardKind = "runs",
): Promise<Result> {
  try {
    if (typeof matchId !== "string" || !MATCH_ID.test(matchId)) {
      return { data: null, error: "Match not found" };
    }
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { data: null, error: "You must be logged in" };
    if (!(await canProduceOverlay(db, matchId, user.id))) {
      return { data: null, error: "Only this match's producers can do that" };
    }
    const found = await loadOverlayTables(db, matchId);
    if (!found) return { data: null, error: "Match not found" };
    if (!found.tournament) {
      return { data: null, error: "This match is not part of a tournament" };
    }
    const { leaderboard, mostWickets, ...rest } = found.snapshots;
    const leaders = board === "wickets" ? mostWickets : leaderboard;
    return {
      data: {
        ...rest,
        ...(leaders && { leaderboard: leaders }),
        ...(mostWickets && { mostWickets }),
      },
      error: null,
    };
  } catch (err) {
    console.error("overlay snapshots failed:", err);
    return { data: null, error: "Could not load the tournament data" };
  }
}
