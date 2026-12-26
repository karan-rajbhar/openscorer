/**
 * Whole matches scored with the functions the app scores with: every live row
 * they write, in order, with the match as a page has it then. The clock goes
 * one second a row, so that {@link timed} can play a match at any pace.
 *
 * The test has to fake `Date` and mock `server-only`.
 */

import { vi } from "vitest";
import { writeLiveState, type LiveStateDoc } from "~/lib/firebase/live-state";
import { endInnings, recordBall, setCurrentBatsmen, setCurrentBowler, undoLastBall } from "~/lib/firebase/rpc/scoring";
import { A, B, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, toStage2 } from "~/lib/firebase/scoring/__fixtures__/stage2";
import type { MatchesRow } from "~/lib/firebase/types";
import type { Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";

export interface MatchRow {
  state: LiveMatchState;
  match: Match;
}

const START = Date.parse("2026-01-10T09:00:00.000Z");
const S = 1000;

export interface Delivery {
  runs?: number;
  wide?: boolean;
  noBall?: boolean;
  wicket?: "bowled" | "caught" | "run_out";
}

export class RealMatch {
  readonly rows: MatchRow[] = [];
  private readonly side;
  private next = { Alpha: 0, Bravo: 0 };

  constructor(overs: number, over: Partial<MatchesRow> = {}) {
    const tables = syntheticTables({
      overs_per_innings: overs,
      status: "scheduled",
      current_innings: null,
      innings_summary: [],
      ...over,
    } as Partial<MatchesRow>);
    this.side = stage2Driver({ ...tables, innings: [] }, true);
    this.first = toStage2(tables).innings![0]!;
  }
  private readonly first;

  private get ctx() {
    return this.side.ctx;
  }

  get now(): LiveMatchState {
    return this.rows.at(-1)!.state;
  }

  private async write<T>(change: () => Promise<T>) {
    vi.setSystemTime(START + this.rows.length * S);
    await change();
    const { ds } = this.side;
    const live = ds.all("live_state").find((d) => d.id === "M") as unknown as LiveStateDoc;
    const { last_change, ...row } = structuredClone(live);
    this.rows.push({
      state: { ...row, last_change_at: last_change?.at ?? null } as unknown as LiveMatchState,
      match: this.matchNow(),
    });
  }

  private matchNow(): Match {
    const { ds } = this.side;
    const doc = ds.all("matches").find((d) => d.id === "M") as unknown as MatchesRow & { best?: string };
    const team = (id: string, players: string[]) => ({
      id,
      name: id === "TA" ? "Alpha" : "Bravo",
      team_players: players.map((user_id) => ({ user_id, is_playing_xi: true, user: { id: user_id, full_name: `Player ${user_id.toUpperCase()}` } })),
    });
    return structuredClone({
      ...doc,
      team1: team("TA", A),
      team2: team("TB", B),
      innings: ds.all("innings"),
      player_of_the_match: doc.best ? { id: doc.best, full_name: `Player ${doc.best.toUpperCase()}` } : null,
    }) as unknown as Match;
  }

  /** What an action of the site does: the match document changes, then the live row is written anew. */
  private change = (fields: Record<string, unknown>) =>
    this.write(async () => {
      await this.side.ds.update("matches", "M", fields);
      await writeLiveState(this.side.ds, "M");
    });

  scheduled = () => this.change({});

  toss = () =>
    this.write(async () => {
      const { ds } = this.side;
      await ds.insert("innings", [{ ...this.first, created_at: new Date().toISOString() }]);
      await ds.update("matches", "M", { status: "live", current_innings: 1, toss_winner_team_id: "TA", toss_decision: "bat" });
      await writeLiveState(ds, "M");
    });

  /** The two at the crease, or who comes in for the one who is out. */
  batters = async () => {
    const s = this.now;
    const batting = s.batting_team_name as "Alpha" | "Bravo";
    const squad = batting === "Alpha" ? A : B;
    const pick = () => squad[this.next[batting]++] ?? null;
    const striker = s.striker_id ?? pick();
    const other = s.non_striker_id ?? pick();
    await this.write(() => setCurrentBatsmen(this.ctx, "M", striker!, other!));
  };

  /** Nobody is left to come in: the other end stays empty. */
  alone = () => this.write(() => setCurrentBatsmen(this.ctx, "M", this.now.striker_id!, null));

  bowler = (n: number) =>
    this.write(() => setCurrentBowler(this.ctx, "M", (this.now.batting_team_name === "Alpha" ? B : A)[6 + (n % 5)]!));

  ball = ({ runs = 0, wide, noBall, wicket }: Delivery = {}) => {
    const s = this.now;
    return this.write(() =>
      recordBall(this.ctx, {
        p_match_id: "M",
        p_bowler_id: s.bowler_id!,
        p_batsman_id: s.striker_id!,
        p_non_striker_id: s.non_striker_id ?? null,
        p_runs_scored: runs,
        p_extras: wide || noBall ? 1 : 0,
        p_extra_type: wide ? "wide" : noBall ? "no_ball" : null,
        p_is_wicket: !!wicket,
        p_dismissal_type: wicket ?? null,
        p_fielder_id: null,
        p_dismissed_player_id: wicket ? s.striker_id! : null,
      }),
    );
  };

  undo = () => this.write(() => undoLastBall(this.ctx, "M"));
  endInnings = () => this.write(() => endInnings(this.ctx, "M"));
  playerOfTheMatch = () => this.change({ best: "b1" });
  /** A name is put right in a squad during the match: the row is written again, and says nothing new. */
  squad = () => this.change({});

  /** Whoever is missing is named, then the ball is bowled; what the scorer does over and over. */
  next_ball = async (delivery: Delivery) => {
    const s = this.now;
    if (!s.striker_id || !s.non_striker_id) await this.batters();
    if (!s.bowler_id) await this.bowler(Math.floor((s.total_balls ?? 0) / 6));
    await this.ball(delivery);
  };

  get over() {
    return this.now.status === "completed";
  }
}

/** The number of the row that was written at a time (the match's own clock). */
const rowAt = (iso: string) => Math.round((Date.parse(iso) - START) / S);

/** The same rows, each written when `at` says. */
export function timed({ state, match }: MatchRow, at: readonly number[]): MatchRow {
  const move = (iso: string | null | undefined) => (iso ? new Date(at[rowAt(iso)]!).toISOString() : null);
  return {
    state: { ...state, updated_at: move(state.updated_at), last_change_at: move(state.last_change_at) },
    match: {
      ...match,
      actual_end_time: move(match.actual_end_time),
      innings: match.innings?.map((i) => ({ ...i, created_at: move(i.created_at) })),
    },
  };
}
