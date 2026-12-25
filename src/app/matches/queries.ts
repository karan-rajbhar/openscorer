"use server";

import { inSquadOrder, type SquadOrderRow } from "~/lib/player-order";
import {
  INNINGS_INTERNAL_FIELDS,
  overDocId,
  SCORING_SCREEN_STORAGE,
  toBallEntry,
  withoutScorecardStorage,
  type OversRow,
} from "~/lib/firebase/scorecard";
import type { BallByBallRow, InningsRow } from "~/lib/firebase/types";
import type { PredictionBase } from "~/lib/scoring-prediction";
import { OVER_DELIVERY_FIELDS } from "~/lib/scoring-delta";
import { playerDirectory } from "~/lib/firebase/directory";
import { createServerClient } from "~/lib/firebase/server";
import { attachMatchTeams } from "~/lib/firebase/team-snapshot";
import { BALL_PLAYER_FIELDS } from "~/lib/ball-log";
import { withMatchPosition } from "~/lib/match-position";
import { withRolesOfTheDay } from "~/lib/match-roles";
import { fetchMatchList } from "./match-list";
import { MATCH_DETAIL_SELECT } from "./match-select";
import type { ScoringAccess } from "./types";

export async function getMatches(filters?: {
  status?: string;
  clubId?: string;
  limit?: number;
}) {
  try {
    const db = await createServerClient();
    return { data: await fetchMatchList(db, filters), error: null };
  } catch (err) {
    console.error("Error fetching matches:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to fetch matches",
    };
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Relations that load both teams' rosters (`teams.roster`, no extra
 * reads) ahead of a scorecard, so its `users` lookups are answered from the
 * roster snapshots. Removed from the result by {@link dropRosterNames}.
 */
const ROSTER_NAMES = `
  _roster1:teams!matches_team1_id_fkey(team_players(user_id, user:users!team_players_user_id_fkey(id, full_name))),
  _roster2:teams!matches_team2_id_fkey(team_players(user_id, user:users!team_players_user_id_fkey(id, full_name)))
`;

function dropRosterNames(row: Record<string, unknown>): void {
  delete row._roster1;
  delete row._roster2;
}


import {
  getCachedMatch,
  setCachedMatch,
  getPendingQuery,
  setPendingQuery,
  clearPendingQuery,
  getCachedLiveState,
  setCachedLiveState,
  getPendingLiveQuery,
  setPendingLiveQuery,
  clearPendingLiveQuery,
} from "~/lib/match-cache";

/**
 * A versioned entry describes the match as of that live_state version, so it
 * can be shared longer than the 2s micro-cache.
 */
const VERSIONED_MATCH_TTL_MS = 15_000;

export async function getMatch(
  matchId: string,
  options?: {
    skipCache?: boolean;
    /**
     * `live_state.version` the caller is reacting to. Cache entries are then
     * per version, so viewers refetching after the same ball share one
     * server read and can never get data from before that change.
     */
    version?: number | null;
  },
) {
  if (!UUID_REGEX.test(matchId)) {
    return { data: null, error: "Invalid match ID" };
  }
  const version = options?.version;
  const versioned = typeof version === "number";
  const cacheKey = versioned ? `${matchId}@v${version}` : matchId;

  if (!options?.skipCache) {
    const cached = getCachedMatch<{ data: unknown; error: string | null }>(
      cacheKey,
    );
    if (cached) {
      return cached;
    }

    const inFlight = getPendingQuery<{ data: unknown; error: string | null }>(
      cacheKey,
    );
    if (inFlight) {
      return inFlight;
    }
  }

  const queryPromise = (async () => {
    try {
      const db = await createServerClient();
      const { data, error } = await db
        .from("matches")
        .select(MATCH_DETAIL_SELECT)
        .eq("id", matchId)
        .single();

      if (error) {
        console.error("Error fetching match:", error);
        return { data: null, error: error.message };
      }
      // The scorecard rows above come from the innings documents themselves
      // (no extra reads); drop their storage arrays from the payload, except
      // the stands the scorecard lists (batters by id).
      if (data?.innings) {
        data.innings = (data.innings as object[]).map((inn) =>
          withoutScorecardStorage(inn, ["fall_of_wickets", "partnerships"]),
        );
      }

      // The over / ball position comes from the current innings.
      const result = {
        data: data ? withRolesOfTheDay(withMatchPosition(data)) : data,
        error: null,
      };
      setCachedMatch(
        cacheKey,
        result,
        versioned ? VERSIONED_MATCH_TTL_MS : undefined,
      );
      return result;
    } finally {
      clearPendingQuery(cacheKey);
    }
  })();

  setPendingQuery(cacheKey, queryPromise);
  return queryPromise;
}

export async function getLiveMatchState(
  matchId: string,
  options?: { skipCache?: boolean },
) {
  if (!UUID_REGEX.test(matchId)) {
    return { data: null, error: "Invalid match ID" };
  }

  if (!options?.skipCache) {
    const cached = getCachedLiveState<{ data: unknown; error: string | null }>(
      matchId,
    );
    if (cached) {
      return cached;
    }

    const inFlight = getPendingLiveQuery<{
      data: unknown;
      error: string | null;
    }>(matchId);
    if (inFlight) {
      return inFlight;
    }
  }

  const queryPromise = (async () => {
    try {
      // One read of `live_state/{matchId}` (built once for older matches)
      // instead of composing the `live_match_state` view (~15 reads).
      const db = await createServerClient();
      const { data, error } = await db.rpc("get_live_state", {
        p_match_id: matchId,
      });

      if (error) {
        return { data: null, error: error.message };
      }
      if (!data) return { data: null, error: "Match not found" };

      const result = { data, error: null };
      setCachedLiveState(matchId, result);
      return result;
    } finally {
      clearPendingLiveQuery(matchId);
    }
  })();

  setPendingLiveQuery(matchId, queryPromise);
  return queryPromise;
}

/**
 * The match's `live_scorecard` doc, built once when a live match predates
 * it. Viewers call this only when their listener finds no doc.
 */
export async function ensureLiveScorecard(matchId: string) {
  if (!UUID_REGEX.test(matchId)) {
    return { data: null, error: "Invalid match ID" };
  }
  try {
    const db = await createServerClient();
    const { data, error } = await db.rpc("ensure_live_scorecard", {
      p_match_id: matchId,
    });
    if (error) return { data: null, error: error.message };
    return { data: data ?? null, error: null };
  } catch (err) {
    console.error("Error in ensureLiveScorecard:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to load scorecard",
    };
  }
}

export async function getScoringState(
  matchId: string,
  options?: {
    /** Also answer {@link ScoringAccess} (the screen asks when it opens). */
    access?: boolean;
  },
) {
  if (!UUID_REGEX.test(matchId)) {
    return { data: null, error: "Invalid match ID" };
  }

  try {
    const db = await createServerClient();
    const access = options?.access ? await scoringAccess(db, matchId) : null;
    // The two team documents come first: their rosters carry every
    // player's name, so the scorecard's user lookups need no reads.
    const { data: stored, error } = await db
      .from("matches")
      .select(
        `
        *,
        recent_client_actions,
        ${ROSTER_NAMES},
        innings(
          *,
          recent_client_actions,
          batting_performances(*, user:users!batting_performances_user_id_fkey(id, full_name)),
          bowling_performances(*, user:users!bowling_performances_user_id_fkey(id, full_name))
        )
      `,
      )
      .eq("id", matchId)
      .single();
    if (stored) dropRosterNames(stored);
    if (error) {
      console.error("Error fetching scoring state:", error);
      return { data: null, error: error.message };
    }
    // The current innings as stored, for the screen's instant scoring
    // (`~/lib/scoring-prediction`); the snapshot shows it as rows.
    const storedCurrent = (
      (stored?.innings ?? []) as Array<InningsRow & { id: string }>
    ).find((i) => i.innings_number === (stored?.current_innings ?? 1));
    // The last actions this state holds, by id: a screen whose reply was
    // lost still has one queued, and would count it a second time. An older
    // one is known when it is sent again; here every read would carry it.
    const memory = stored as { recent_client_actions?: string[] | null } | null;
    const applied = [
      ...(memory?.recent_client_actions ?? []).slice(-20),
      ...(storedCurrent?.recent_client_actions ?? []).slice(-20),
    ];
    delete memory?.recent_client_actions;
    let baseInnings: (InningsRow & { id: string }) | null = null;
    if (storedCurrent) {
      const copy: Record<string, unknown> = { ...storedCurrent };
      delete copy.batting_performances;
      delete copy.bowling_performances;
      for (const k of INNINGS_INTERNAL_FIELDS) delete copy[k];
      baseInnings = copy as unknown as InningsRow & { id: string };
    }
    // The stands and the fall of wickets stay (SCORING_SCREEN_STORAGE).
    if (stored?.innings) {
      stored.innings = (stored.innings as object[]).map((inn) =>
        withoutScorecardStorage(inn, SCORING_SCREEN_STORAGE),
      );
    }
    if (stored) await attachMatchTeams(db, [stored]);
    // The over / ball position comes from the current innings.
    const match = stored ? withMatchPosition(stored) : stored;
    type InningsWithPerformances = {
      id: string;
      innings_number: number;
      total_balls: number | null;
      batting_performances: Array<{
        user_id: string;
        is_current_batsman: boolean | null;
        is_striker: boolean | null;
        is_out: boolean | null;
        runs_scored: number | null;
        balls_faced: number | null;
        fours: number | null;
        sixes: number | null;
        user: { id: string; full_name: string } | null;
      }>;
      bowling_performances: Array<{
        user_id: string;
        is_current_bowler: boolean | null;
        overs_bowled: number | null;
        maidens: number | null;
        runs_conceded: number | null;
        wickets_taken: number | null;
        user: { id: string; full_name: string } | null;
      }>;
    };
    const innings = (match?.innings ??
      []) as unknown as InningsWithPerformances[];
    const current = innings.find(
      (i) => i.innings_number === match?.current_innings,
    );
    const striker =
      current?.batting_performances.find(
        (p) => p.is_striker && p.is_current_batsman,
      ) ?? null;
    const nonStriker =
      current?.batting_performances.find(
        (p) => !p.is_striker && p.is_current_batsman,
      ) ?? null;
    const bowler =
      current?.bowling_performances.find((p) => p.is_current_bowler) ?? null;
    let thisOverDeliveries: Array<{
      id: string;
      over_number?: number;
      ball_number?: number;
      runs_scored: number | null;
      extras: number | null;
      extra_type: string | null;
      is_wicket: boolean | null;
      dismissal_type?: string | null;
      bowler_id?: string | null;
      batsman_id?: string | null;
      non_striker_id?: string | null;
      dismissed_player_id?: string | null;
      fielder_id?: string | null;
      no_ball_runs?: string | null;
    }> = [];
    let lastOverBowlerId: string | null = null;
    /**
     * The over on the screen and the one before it: with both, the screen
     * can tell who may bowl now, also in the middle of an over. And the last
     * ball's with the one before it, to take that ball back itself
     * (`entryFromDocs` in `~/lib/scoring-undo`): one more between two overs.
     */
    let oversAtHand: OversRow[] = [];
    if (current) {
      const bpo = match?.balls_per_over || 6;
      const totalBalls = current.total_balls ?? 0;
      const ongoingOver = Math.floor(totalBalls / bpo);
      const isOverBoundary = totalBalls > 0 && totalBalls % bpo === 0;
      // If a bowler is currently assigned, we are in/starting the new over (ongoingOver) awaiting deliveries.
      // Only when NO bowler is assigned yet (at over boundary, awaiting bowler selection) do we show the completed over for review.
      const displayOver = isOverBoundary && !bowler ? ongoingOver - 1 : ongoingOver;
      const overBefore = ongoingOver - 1;
      const lastOver = storedCurrent?.last_ball?.over_number ?? displayOver;

      // Whole rows: the over documents are rebuilt from them for the base.
      const read = await Promise.all(
        [...new Set([lastOver - 1, lastOver, overBefore, displayOver])]
          .filter((over) => over >= 0)
          .map(async (over) => {
            const { data: balls } = await db
              .from("ball_by_ball")
              .select("*")
              .eq("innings_id", current.id)
              .eq("over_number", over)
              .order("seq");
            return { over, balls: (balls ?? []) as unknown as BallByBallRow[] };
          }),
      );
      const ballsOf = (over: number) => read.find((r) => r.over === over)?.balls ?? [];
      thisOverDeliveries = ballsOf(displayOver).map((b) => {
        const out: Record<string, unknown> = {};
        for (const f of OVER_DELIVERY_FIELDS)
          out[f] = (b as unknown as Record<string, unknown>)[f] ?? null;
        return out as unknown as (typeof thisOverDeliveries)[number];
      });
      oversAtHand = read
        .filter(({ balls }) => balls.length > 0)
        .map(({ over, balls }) => ({
          id: overDocId(current.id, over),
          match_id: balls[0]!.match_id ?? matchId,
          innings_id: current.id,
          over_number: over,
          balls: balls.map(toBallEntry),
          updated_at: null,
        }));
      lastOverBowlerId = ballsOf(overBefore).at(-1)?.bowler_id ?? null;
    }
    return {
      data: {
        match,
        strikerId: striker?.user_id ?? null,
        nonStrikerId: nonStriker?.user_id ?? null,
        bowlerId: bowler?.user_id ?? null,
        lastOverBowlerId,
        thisOverDeliveries,
      },
      base: (baseInnings && current && baseInnings.id === current.id
        ? { innings: baseInnings, overs: oversAtHand }
        : null) satisfies PredictionBase | null,
      ...(applied.length > 0 ? { applied } : {}),
      // Only when asked for and known.
      ...(access ? { access } : {}),
      error: null,
    };
  } catch (err) {
    console.error("Error in getScoringState:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to load scoring state",
    };
  }
}

/** {@link ScoringAccess} for the session's user; null when signed out or unknown. */
async function scoringAccess(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
): Promise<ScoringAccess | null> {
  try {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return null;
    const { data, error } = await db.rpc<boolean>("is_match_admin", {
      p_match_id: matchId,
    });
    // Not answered is "unknown", never "no".
    if (error) return null;
    return { uid: user.id, canScore: Boolean(data) };
  } catch {
    return null;
  }
}

export async function getTeamPlayers(teamId: string) {
  try {
    const db = await createServerClient();
    // One read: the team's roster carries its players with their profiles.
    const { data: team, error: teamError } = await db
      .from("teams")
      .select(
        "id, team_players(*, user:users!team_players_user_id_fkey(id, full_name, avatar_url, username))",
      )
      .eq("id", teamId)
      .maybeSingle();
    if (teamError) return { data: null, error: teamError.message };
    if (team) {
      const rows = (team.team_players ?? []) as SquadOrderRow[];
      // A set batting order first, then A to Z (`inSquadOrder`): every
      // picker on the scoring screen starts from this list.
      return { data: inSquadOrder(rows), error: null };
    }
    const { data, error } = await db
      .from("team_players")
      .select(
        `
        *,
        user:users!team_players_user_id_fkey(id, full_name, avatar_url, username)
      `,
      )
      .eq("team_id", teamId)
      .order("batting_order");
    if (error) return { data: null, error: error.message };
    return {
      data: inSquadOrder((data ?? []) as SquadOrderRow[]),
      error: null,
    };
  } catch (err) {
    console.error("Error in getTeamPlayers:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to load players",
    };
  }
}


export async function getMatchBallLog(matchId: string) {
  try {
    const db = await createServerClient();
    // `ball_by_ball` rows with `innings(innings_number, team_id)`, in seq
    // order: a completed innings from its archive (1 read instead of one
    // per over), the innings in play from its over documents.
    const { data, error } = await db.rpc<Record<string, unknown>[]>(
      "match_ball_log",
      { p_match_id: matchId },
    );
    if (error) {
      console.error("Error fetching ball log:", error);
      return { data: null, error: error.message };
    }
    // Player names from the teams' rosters (2 reads) instead of a profile
    // read per player.
    const balls = (data ?? []) as Record<string, unknown>[];
    const ids = new Set<string>();
    for (const b of balls) {
      for (const [, field] of BALL_PLAYER_FIELDS) {
        if (typeof b[field] === "string") ids.add(b[field] as string);
      }
    }
    const { data: teams } = await db
      .from("matches")
      .select("team1_id, team2_id")
      .eq("id", matchId)
      .maybeSingle();
    const names = await playerDirectory(
      db,
      [teams?.team1_id, teams?.team2_id],
      ids,
    );
    for (const b of balls) {
      for (const [alias, field] of BALL_PLAYER_FIELDS) {
        const id = b[field];
        b[alias] = typeof id === "string" ? (names.get(id) ?? null) : null;
      }
    }
    return { data, error: null };
  } catch (err) {
    console.error("Error in getMatchBallLog:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to fetch ball log",
    };
  }
}

export async function getFullMatchForExport(matchId: string) {
  if (!UUID_REGEX.test(matchId)) {
    return { data: null, error: "Invalid match ID" };
  }

  try {
    const [matchRes, ballsRes] = await Promise.all([
      getMatch(matchId),
      getMatchBallLog(matchId),
    ]);

    if (matchRes.error || !matchRes.data) {
      return { data: null, error: matchRes.error ?? "Match not found" };
    }

    // Without its balls it would pass for a match entered by its totals.
    if (ballsRes.error) return { data: null, error: ballsRes.error };

    const match = matchRes.data as unknown as import("~/lib/match-types").Match;
    const balls = (ballsRes.data ??
      []) as unknown as import("~/lib/match-types").BallEvent[];
    // A copy: the cache hands the match itself to everyone who looks at it.
    const innings = match.innings?.map((inn) => ({
      ...inn,
      ball_by_ball: balls.filter((b) => b.innings_id === inn.id),
    }));
    return { data: { ...match, innings }, error: null };
  } catch (err) {
    console.error("Error in getFullMatchForExport:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to export match",
    };
  }
}

