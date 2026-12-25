import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const state: { ds: unknown; userId: string | null } = { ds: null, userId: null };
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () =>
          state.userId
            ? ({ id: state.userId, email: null, phone: null, user_metadata: {} } as never)
            : null,
      }),
  };
});

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { applyMatchChange } from "~/lib/firebase/rpc/match-changes";
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { abandonMatch, createMatch } from "~/app/matches/mutations";
import { getMatch, getScoringState } from "~/app/matches/queries";
import { formatMatchResult, type MatchResultContext } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { noShowOf } from "~/lib/no-show";
import { timetable } from "~/lib/timetable";
import { serializableFirestore } from "~/test/serializable-firestore";
import { overridePointsTableEntry } from "./actions";
import { createNextRound, markFinal, previewNextRound, putThrough } from "./bracket-actions";

const seed = JSON.parse(
  readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8"),
) as Record<string, Doc[]>;

// The seed's knockout tournament: 3 confirmed teams, organised by user 2.
const KNOCKOUT = "850e8400-e29b-41d4-a716-446655440002";
const ORGANISER = "550e8400-e29b-41d4-a716-446655440002";

let ds: MemoryDataSource;

async function knockoutMatches(tournament = KNOCKOUT) {
  return (await ds.query("matches", [
    { field: "tournament_id", op: "==", value: tournament },
  ])).filter((m) => m.stage === "knockout");
}

beforeEach(() => {
  ds = new MemoryDataSource(seed);
  state.ds = ds;
  state.userId = ORGANISER;
  vi.useRealTimers();
});

describe("bracket actions", () => {
  it("previews and creates the first round with a bye, then the final", async () => {
    const preview = await previewNextRound(KNOCKOUT);
    expect(preview.error).toBeNull();
    expect(preview.data).toMatchObject({
      kind: "knockout",
      label: "First round",
      byes: [expect.any(String)],
    });
    expect(preview.data!.matches).toHaveLength(1);
    // Nothing written by a preview.
    expect(await knockoutMatches()).toHaveLength(0);

    const created = await createNextRound(KNOCKOUT);
    expect(created).toEqual({ data: { count: 1, label: "First round" }, error: null });
    const [first] = await knockoutMatches();
    expect(first).toMatchObject({
      stage: "knockout",
      round: 1,
      status: "scheduled",
      tournament_id: KNOCKOUT,
      match_admins: [ORGANISER],
    });
    expect(String(first!.title)).toMatch(/^First round: .+ vs .+$/);
    // The day after the tournament's latest fixture (5 Sep 2024).
    expect(first!.scheduled_at).toBe("2024-09-06T10:00:00.000Z");
    expect(first!.team1_snapshot).toMatchObject({ name: expect.any(String) });

    // Not before the first round has a result.
    expect((await previewNextRound(KNOCKOUT)).data?.kind).toBe("waiting");
    expect((await createNextRound(KNOCKOUT)).error).toMatch(/still to finish/);

    await ds.update("matches", first!.id, {
      status: "completed",
      winning_team_id: first!.team2_id,
      result_type: "win",
    });
    const final = await createNextRound(KNOCKOUT);
    expect(final).toEqual({ data: { count: 1, label: "Final" }, error: null });
    const ko = await knockoutMatches();
    const finalMatch = ko.find((m) => m.round === 2)!;
    expect([finalMatch.team1_id, finalMatch.team2_id]).toContain(first!.team2_id);
    expect([finalMatch.team1_id, finalMatch.team2_id]).not.toContain(first!.team1_id);
  });

  it("is for the organiser only", async () => {
    state.userId = "550e8400-e29b-41d4-a716-446655440003";
    expect((await previewNextRound(KNOCKOUT)).error).toBe(
      "Only tournament organisers can create rounds",
    );
    // Nor says anybody else which match of a league was its final.
    state.userId = ORGANISER;
    const [match] = seed.matches!.filter((m) => m.tournament_id === "850e8400-e29b-41d4-a716-446655440001");
    expect((await markFinal(String(match!.tournament_id), match!.id, true)).error).toBe("Only tournament organisers can create rounds");
    state.userId = null;
    expect((await createNextRound(KNOCKOUT)).error).toBe("You must be logged in");
  });

  it("offers a league its final, and says that its table can still change", async () => {
    const LEAGUE = "850e8400-e29b-41d4-a716-446655440001";
    const league = await previewNextRound(LEAGUE, {});
    expect(league.error).toBe("Only tournament organisers can create rounds");
    state.userId = "550e8400-e29b-41d4-a716-446655440001";
    const res = await previewNextRound(LEAGUE);
    expect(res.data).toMatchObject({
      kind: "knockout",
      label: "Final",
      matches: [{ label: "Final" }],
      needsGroupCount: false,
      needsQualifiers: true,
      qualifiersPerGroup: 2,
      // Of its four teams one is out.
      teamCount: 3,
      // One is live, one is scheduled, and two of the three have no match yet.
      message: "3 matches are still to play, so the table can change.",
    });
    expect((await previewNextRound(LEAGUE, { qualifiersPerGroup: 5 })).data).toMatchObject({
      kind: "invalid",
      needsQualifiers: true,
      message: "Choose 2 to 3 teams",
    });
    for (const m of (await ds.query("matches", [{ field: "tournament_id", op: "==", value: LEAGUE }]))) await ds.delete("matches", m.id);
    expect((await previewNextRound(LEAGUE)).data).toMatchObject({
      kind: "invalid",
      needsQualifiers: false,
      message: "Make the league's matches first",
    });
  });
});

describe("a created round", () => {
  it("takes the tournament's rules and starts at the organiser's chosen time", async () => {
    // The seed's ODI knockout keeps its overs in custom_overs only.
    expect((await createNextRound(KNOCKOUT, {}, "not a date")).error).toBe(
      "Pick the first match's day and time",
    );
    const first = "2026-12-10T04:30:00.000Z"; // 10:00 in India
    expect((await createNextRound(KNOCKOUT, {}, first)).error).toBeNull();
    const [created] = await knockoutMatches();
    expect(created).toMatchObject({
      match_format: "ODI",
      overs_per_innings: 50,
      wickets_per_innings: 10,
      scheduled_at: first,
    });
  });

  it("is not created once the tournament is over", async () => {
    await ds.update("tournaments", KNOCKOUT, { status: "completed" });
    expect((await createNextRound(KNOCKOUT)).error).toBe("This tournament is over");
    expect(await knockoutMatches()).toHaveLength(0);
  });
});

const MIXED = "850e8400-e29b-41d4-a716-4466554400aa";

/** Innings summary entry: team, innings number, runs / wickets off balls. */
const inn = (
  team: string,
  n: number,
  runs: number,
  wkts: number,
  balls: number,
  target: number | null = null,
) => ({
  team_id: team,
  innings_number: n,
  total_runs: runs,
  total_wickets: wkts,
  total_balls: balls,
  target_runs: target,
});

/**
 * A mixed tournament of six teams with its group stage created. Seeds are
 * dealt in a snake: group A is t1, t4, t5; group B t2, t3, t6. Returns a
 * way to record a group match's result.
 */
async function mixedCupGroups() {
  const ids = ["t1", "t2", "t3", "t4", "t5", "t6"];
  await ds.insert("tournaments", [
    { id: MIXED, name: "Mixed cup", tournament_format: "mixed", created_by: ORGANISER },
  ]);
  await ds.insert(
    "teams",
    ids.map((id) => ({ id, name: id.toUpperCase(), created_by: ORGANISER })),
  );
  await ds.insert(
    "tournament_registrations",
    ids.map((id, i) => ({
      id: `r-${id}`,
      tournament_id: MIXED,
      team_id: id,
      status: "confirmed",
      registered_at: `2026-01-0${i + 1}T00:00:00.000Z`,
    })),
  );
  expect((await createNextRound(MIXED, { groupCount: 2 })).error).toBeNull();
  const groupMatches = (
    await ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }])
  ).filter((m) => m.stage === "group");
  const between = (a: string, b: string) =>
    groupMatches.find(
      (m) =>
        (m.team1_id === a && m.team2_id === b) ||
        (m.team1_id === b && m.team2_id === a),
    )!;
  return (a: string, b: string, winner: string, extra: Record<string, unknown> = {}) =>
    ds.update("matches", between(a, b).id, {
      status: "completed",
      result_type: "win",
      winning_team_id: winner,
      ...extra,
    });
}

describe("group net run rate", () => {
  it("counts a DLS chase at its revised overs", async () => {
    const result = await mixedCupGroups();
    // Group A goes round in a circle, so net run rate decides it. t1 beat t4
    // on DLS: 180/6, then t4 110/7 chasing 121 in 12 overs.
    await result("t1", "t4", "t1", {
      dls_revision: { innings_number: 2, target_runs: 121, overs: 12 },
      innings_summary: [inn("t1", 1, 180, 6, 120), inn("t4", 2, 110, 7, 72, 121)],
    });
    await result("t4", "t5", "t4", {
      innings_summary: [inn("t4", 1, 150, 5, 120), inn("t5", 2, 140, 5, 120, 151)],
    });
    await result("t5", "t1", "t5", {
      innings_summary: [inn("t5", 1, 150, 5, 120), inn("t1", 2, 145, 5, 120, 151)],
    });
    await result("t2", "t3", "t2");
    await result("t2", "t6", "t2");
    await result("t3", "t6", "t3");

    // Charging t1 the 20 overs of its innings (not t4's target off 12)
    // would put t4 top of group A.
    const preview = await previewNextRound(MIXED, { qualifiersPerGroup: 1 });
    expect(preview.data).toMatchObject({
      label: "Final",
      matches: [{ home: "T1", away: "T2" }],
    });
  });
});

/** Group A: t1, t4, t5 in this order; group B: t2, t3, t6. */
async function playedGroups() {
  const result = await mixedCupGroups();
  await result("t1", "t4", "t1");
  await result("t1", "t5", "t1");
  await result("t4", "t5", "t4");
  await result("t2", "t3", "t2");
  await result("t2", "t6", "t2");
  await result("t3", "t6", "t3");
  await recalculateTournamentStandings(ds, MIXED);
}

describe("who goes through", () => {
  const semis = async () =>
    (await previewNextRound(MIXED)).data?.matches.map((m) => `${m.home} v ${m.away}`);

  it("counts a group's match made again with New match, and waits for it", async () => {
    await playedGroups();
    const [old] = (await ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }])).filter(
      (m) => m.stage === "group" && [m.team1_id, m.team2_id].includes("t4") && [m.team1_id, m.team2_id].includes("t5"),
    );
    await ds.delete("matches", old!.id);
    const made = await createMatch({
      title: "", matchFormat: "T20", oversPerInnings: 20, team1Id: "t4", team2Id: "t5", tournamentId: MIXED, scheduledAt: "2026-07-05T10:00:00.000Z",
    });
    expect(made.error).toBeNull();
    expect((await previewNextRound(MIXED)).data?.kind).toBe("waiting");

    await ds.update("matches", String(made.data!.id), { status: "completed", result_type: "win", winning_team_id: "t5" });
    expect(await semis()).toEqual(["T1 v T3", "T2 v T5"]);
  });

  it("follows the points the organisers took and whom they put out or through", async () => {
    await playedGroups();
    expect(await semis()).toEqual(["T1 v T3", "T2 v T4"]);

    expect(await overridePointsTableEntry(MIXED, "t4", -4, "An unregistered player")).toEqual({ success: true });
    expect(await semis()).toEqual(["T1 v T3", "T2 v T5"]);

    await overridePointsTableEntry(MIXED, "t4", 0, null, "in_contention");
    await overridePointsTableEntry(MIXED, "t1", 0, "Withdrew", "eliminated");
    expect(await semis()).toEqual(["T4 v T3", "T2 v T5"]);

    // What is previewed is what is made; put out afterwards, a team stays in the round it plays.
    expect((await createNextRound(MIXED)).error).toBeNull();
    await overridePointsTableEntry(MIXED, "t3", 0, null, "eliminated");
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "waiting", message: "2 matches of the current round still to finish." });
  });
});

describe("a round with a timetable", () => {
  const FIRST = "2026-12-26T04:30:00.000Z"; // 10:00 in India
  const at = (minutes: number) => new Date(Date.parse(FIRST) + minutes * 60_000).toISOString();
  const cup = () => ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }]);
  const whenAndWhere = (matches: Doc[]) => matches.map((m) => `${String(m.scheduled_at)} ${String(m.venue)}`).sort();

  it("plays the groups on one day, on two pitches", async () => {
    await mixedCupGroups();
    for (const { id } of await cup()) await ds.delete("matches", id);
    const { data } = await previewNextRound(MIXED, { groupCount: 2 });
    // The page works out the same days from what it is shown.
    const planned = data!.matches.map(({ teams, round }) => ({ teams, round }));
    const plan = { every: "once", minutes: 30, pitches: 2 } as const;
    expect((await createNextRound(MIXED, { groupCount: 2 }, FIRST, plan)).data).toMatchObject({ count: 6 });
    const made = await cup();
    expect(whenAndWhere(made)).toEqual([0, 30, 60].flatMap((m) => [`${at(m)} Pitch 1`, `${at(m)} Pitch 2`]));
    const shown = timetable(planned, FIRST, plan);
    for (const [i, { teams }] of planned.entries()) {
      const match = made.find((m) => m.team1_id === teams[0] && m.team2_id === teams[1]);
      expect(match).toMatchObject({ scheduled_at: shown[i]!.scheduled_at, venue: `Pitch ${shown[i]!.pitch}`, round: planned[i]!.round });
    }
  });

  it("plays the semi-finals one after the other, or a day apart", async () => {
    await playedGroups();
    const semis = async (every: "once" | "day") => {
      expect((await createNextRound(MIXED, {}, FIRST, { every, minutes: 60, pitches: 1 })).data).toEqual({ count: 2, label: "Semi-final" });
      const made = await knockoutMatches(MIXED);
      for (const { id } of made) await ds.delete("matches", id);
      return whenAndWhere(made);
    };
    expect(await semis("once")).toEqual([`${at(0)} null`, `${at(60)} null`]);
    expect(await semis("day")).toEqual([`${at(0)} null`, `${at(24 * 60)} null`]);
  });

  it("takes none that cannot be played, and without one all stays as it was", async () => {
    await playedGroups();
    expect((await createNextRound(MIXED, {}, FIRST, { every: "once", minutes: -5, pitches: 1 })).error).toMatch(/minutes/);
    expect(await knockoutMatches(MIXED)).toEqual([]);
    await createNextRound(MIXED, {}, FIRST);
    expect(whenAndWhere(await knockoutMatches(MIXED))).toEqual([`${at(0)} null`, `${at(0)} null`]);
  });
});

describe("the rounds after the first", () => {
  /** The matches of a round, won by the side that is named first. */
  async function wonAtHome(matches: Doc[]) {
    for (const m of matches) await ds.update("matches", m.id, { status: "completed", result_type: "win", winning_team_id: m.team1_id });
    await recalculateTournamentStandings(ds, MIXED);
  }

  it("takes those who had a bye into the next round, three going through from each group", async () => {
    await playedGroups();
    const first = await previewNextRound(MIXED, { qualifiersPerGroup: 3 });
    expect(first.data).toMatchObject({ label: "First round", byes: ["T1", "T2"] });
    expect((await createNextRound(MIXED, { qualifiersPerGroup: 3 })).error).toBeNull();
    await wonAtHome(await knockoutMatches(MIXED));
    expect((await previewNextRound(MIXED)).data).toMatchObject({ label: "Semi-final", matches: [{ home: "T1", away: "T3" }, { home: "T2", away: "T4" }] });
  });

  const seedsKept = async (tournament: string) => (await ds.getById("tournaments", tournament))?.knockout_seeds ?? null;

  it("offers a semi-final that was washed out and deleted again, and makes that one only", async () => {
    await playedGroups();
    expect((await createNextRound(MIXED)).error).toBeNull();
    const [washedOut, other] = await knockoutMatches(MIXED);
    await wonAtHome([other!]);
    await ds.update("matches", washedOut!.id, { status: "abandoned", result_type: "abandoned" });
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "undecided", message: "1 match has no winner yet. Decide it (a super over or a replay) first." });
    await ds.delete("matches", washedOut!.id);
    expect((await previewNextRound(MIXED)).data).toMatchObject({
      kind: "knockout", label: "Semi-final", message: "Semi-final 1 was deleted", byes: [], needsQualifiers: false,
      matches: [{ label: "Semi-final 1", home: "T1", away: "T3" }],
    });
    const kept = await ds.getById("tournaments", MIXED);
    expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Semi-final" });
    const { title, stage, round, team1_id, team2_id } = washedOut!;
    const [again, ...more] = (await knockoutMatches(MIXED)).filter((m) => m.id !== other!.id);
    expect([again, more]).toMatchObject([{ title, stage, round, team1_id, team2_id, status: "scheduled" }, []]);
    expect(await ds.getById("tournaments", MIXED)).toEqual(kept);
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "waiting", message: "1 match of the current round still to finish." });
  });

  it("has the side whose opponents did not turn up, and asks the organisers when neither came", async () => {
    await playedGroups();
    expect((await createNextRound(MIXED)).error).toBeNull();
    const semis = ((await knockoutMatches(MIXED)) as unknown as Match[]).sort((a, b) => a.title.localeCompare(b.title));
    // T1 v T3 and T2 v T4.
    const [one, two] = semis as [Match, Match];
    const gone = (match: Match, missing: "team1" | "both") => abandonMatch(match.id, noShowOf({ ...match, team1: { id: "", name: "" }, team2: { id: "", name: "" } }, missing).params);

    expect((await gone(one, "team1")).error).toBeNull();
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "waiting", message: "1 match of the current round still to finish." });
    expect((await gone(two, "both")).error).toBeNull();
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "undecided", undecided: [{ id: two.id, ended: "Abandoned" }] });
    expect((await putThrough(MIXED, two.id, [two.team2_id])).error).toBeNull();
    expect((await previewNextRound(MIXED)).data).toMatchObject({ kind: "knockout", label: "Final", matches: [{ home: "T4", away: "T3" }] });
  });

  /** Made with New match, a while later. */
  const newMatch = async (team1Id: string, team2Id: string) => {
    vi.setSystemTime(Date.now() + 60_000);
    const { data, error } = await createMatch({ title: "", matchFormat: "T20", oversPerInnings: 20, team1Id, team2Id, tournamentId: MIXED, scheduledAt: "2026-07-20T10:00:00.000Z" });
    expect(error).toBeNull();
    return String(data!.id);
  };
  const wonBy = (id: string, winning_team_id: string) => {
    vi.setSystemTime(Date.now() + 60_000);
    return ds.update("matches", id, { status: "completed", result_type: "win", winning_team_id, actual_end_time: new Date().toISOString() });
  };
  const next = async () => (await previewNextRound(MIXED)).data;

  /** The semi-finals are made, and T1 v T4 of group A was rained off. */
  async function lackingOne() {
    await playedGroups();
    const its = (await ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }])).find((m) => [m.team1_id, m.team2_id].sort().join() === "t1,t4")!;
    await ds.update("matches", its.id, { status: "abandoned", result_type: "no_result", winning_team_id: null });
    await createNextRound(MIXED);
  }
  /** T1 and T4 win their semi-finals. */
  const semisWon = async (ids: string[]) => {
    for (const id of ids) {
      const { team1_id, team2_id } = (await ds.getById("matches", id))!;
      await wonBy(id, [team1_id, team2_id].includes("t1") ? "t1" : "t4");
    }
  };
  const idsOf = (matches: Doc[]) => matches.map((m) => m.id);

  it("does not take a match of the groups, rained off and played late, for the final of the same two", async () => {
    await lackingOne();
    await wonBy(await newMatch("t1", "t4"), "t4");
    await semisWon(idsOf(await knockoutMatches(MIXED)));
    // The two are level in their group: either can be the better seed.
    expect((await next())?.matches.map((m) => [m.home, m.away].sort())).toEqual([["T1", "T4"]]);
    expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Final" });
  });

  it("does not take it for that final either when the semi-finals were made with New match", async () => {
    await lackingOne();
    const semis: string[] = [];
    for (const m of await knockoutMatches(MIXED)) {
      await ds.delete("matches", m.id);
      semis.push(await newMatch(String(m.team1_id), String(m.team2_id)));
    }
    await wonBy(await newMatch("t1", "t4"), "t4");
    await semisWon(semis);
    expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Final" });
    const final = (await knockoutMatches(MIXED))[0]!;
    await ds.update("matches", final.id, { status: "abandoned", result_type: "abandoned" });
    // Not won by T4, who beat T1 for the group before the final was made.
    expect(await next()).toMatchObject({ kind: "undecided", undecided: [{ id: final.id, final: true }] });
  });

  it("takes a semi-final and a final made again with New match for those that were deleted", async () => {
    await playedGroups();
    await newMatch("t1", "t3");
    await createNextRound(MIXED);
    // Both are gone, and one of them is made again: the other is missing, whoever would go on now.
    for (const m of await knockoutMatches(MIXED)) await ds.delete("matches", m.id);
    const alone = await newMatch("t2", "t4");
    expect(await next()).toMatchObject({ label: "Semi-final", needsQualifiers: false, matches: [{ label: "Semi-final 1", home: "T1", away: "T3" }] });
    await ds.delete("matches", alone);
    expect(await next()).toMatchObject({ label: "Semi-final", needsQualifiers: true, matches: [{}, {}] });

    await createNextRound(MIXED);
    const [first, second] = await knockoutMatches(MIXED);
    await wonAtHome([second!]);
    await ds.delete("matches", first!.id);
    // They have a match already, but that was made before the semi-finals.
    expect(await next()).toMatchObject({ message: "Semi-final 1 was deleted" });
    const semi = await newMatch("t3", "t1");
    expect(await next()).toMatchObject({ kind: "waiting", matches: [] });
    await wonBy(semi, "t3");
    expect(await next()).toMatchObject({ label: "Final", message: null, matches: [{ label: "Final", home: "T2", away: "T3" }] });

    await createNextRound(MIXED);
    await ds.delete("matches", (await knockoutMatches(MIXED)).find((m) => m.round === 2)!.id);
    expect(await next()).toMatchObject({ label: "Final", message: null, matches: [{ label: "Final" }] });
    const final = await newMatch("t2", "t3");
    expect(await next()).toMatchObject({ kind: "waiting" });
    await wonBy(final, "t3");
    expect(await next()).toMatchObject({ kind: "complete", message: "T3 won the tournament." });
  });

  it("keeps the cup's teams with its first round, and goes by them from then on", async () => {
    await playedGroups();
    expect(await seedsKept(MIXED)).toBeNull();
    await createNextRound(MIXED, { qualifiersPerGroup: 3 });
    expect(await seedsKept(MIXED)).toEqual(["t1", "t2", "t4", "t3", "t5", "t6"]);
    // The groups' results are put right, and the round is called something else.
    for (const m of await ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }])) {
      await ds.update("matches", m.id, m.stage === "group" ? { winning_team_id: m.winning_team_id === m.team1_id ? m.team2_id : m.team1_id } : { title: "Quarter-final 1: here" });
    }
    await wonAtHome(await knockoutMatches(MIXED));
    expect((await createNextRound(MIXED)).data).toEqual({ count: 2, label: "Semi-final" });
    const semiFinals = (await knockoutMatches(MIXED)).filter((m) => m.round === 2);
    expect(semiFinals.map((m) => [m.team1_id, m.team2_id])).toEqual([["t1", "t3"], ["t2", "t4"]]);
    expect(await seedsKept(MIXED)).toEqual(["t1", "t2", "t4", "t3", "t5", "t6"]);
  });

  it("has as many go through as before when all of its first round is deleted", async () => {
    await playedGroups();
    expect((await next())).toMatchObject({ label: "Semi-final", needsQualifiers: true, qualifiersPerGroup: 2 });
    await createNextRound(MIXED, { qualifiersPerGroup: 1 });
    await ds.delete("matches", (await knockoutMatches(MIXED))[0]!.id);
    expect(await next()).toMatchObject({ label: "Final", needsQualifiers: true, qualifiersPerGroup: 1, matches: [{ home: "T1", away: "T2" }] });
    expect((await previewNextRound(MIXED, { qualifiersPerGroup: 2 })).data).toMatchObject({ label: "Semi-final", qualifiersPerGroup: 2 });
    expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Final" });
  });

  describe("after a match that nobody won", () => {
    const RAIN = { status: "abandoned", result_type: "abandoned", winning_team_id: null, result_description: "Match abandoned: Rain" };
    /** The semi-finals are made: T1 beat T3, and T2 v T4 was washed out. */
    async function washedOut() {
      await playedGroups();
      await createNextRound(MIXED);
      const semis = await knockoutMatches(MIXED);
      const [one, wet] = ["t1", "t2"].map((t) => semis.find((m) => m.team1_id === t)!);
      await wonBy(one!.id, "t1");
      await ds.update("matches", wet!.id, RAIN);
      await recalculateTournamentStandings(ds, MIXED);
      return wet!.id;
    }
    const through = async (id: string) => (await ds.getById("matches", id))?.through ?? null;
    const asked = async () => (await next())?.undecided.map((m) => [m.label, ...m.chosen]);

    it("asks who goes through, and makes the final with them", async () => {
      const wet = await washedOut();
      const table = await ds.query("tournament_standings", []);
      expect(await next()).toMatchObject({
        kind: "undecided", matches: [],
        undecided: [{ id: wet, label: "Semi-final 2", ended: "Abandoned", final: false, chosen: [], teams: [{ id: "t2", name: "T2" }, { id: "t4", name: "T4" }] }],
      });
      expect(await putThrough(MIXED, wet, ["t4"])).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "knockout", label: "Final", matches: [{ home: "T1", away: "T4" }], undecided: [{ id: wet, chosen: ["t4"] }] });
      // On second thoughts the other.
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "knockout", matches: [{ home: "T1", away: "T2" }], undecided: [{ id: wet, chosen: ["t2"] }] });
      // It is no win, in no table.
      expect(await ds.getById("matches", wet)).toMatchObject({ ...RAIN, through: { team_ids: ["t2"], cup: false } });
      await recalculateTournamentStandings(ds, MIXED);
      const figures = (rows: Doc[]) => rows.map(({ updated_at: _, ...row }) => row);
      expect(figures(await ds.query("tournament_standings", []))).toEqual(figures(table));

      expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Final" });
      expect(await next()).toMatchObject({ kind: "waiting", undecided: [] });
    });

    it("is said on the match's page and its scoring screen at once", async () => {
      const wet = await washedOut();
      const said = async () => [
        formatMatchResult((await getMatch(wet)).data as unknown as MatchResultContext),
        formatMatchResult((await getScoringState(wet)).data!.match as unknown as MatchResultContext),
      ];
      expect(await said()).toEqual(["Match abandoned: Rain", "Match abandoned: Rain"]);
      const before = await ds.getById("live_state", wet);
      await putThrough(MIXED, wet, ["t4"]);
      expect(await said()).toEqual(["Match abandoned: Rain. T4 go through", "Match abandoned: Rain. T4 go through"]);
      // A page that is open somewhere reads the match again.
      const after = await ds.getById("live_state", wet);
      expect(after!.match_rev).not.toEqual(before?.match_rev);
    });

    it("has it changed only until the final is made with somebody", async () => {
      const wet = await washedOut();
      await putThrough(MIXED, wet, ["t4"]);
      await createNextRound(MIXED);
      const made = { error: "The final is made with T4. Delete it first." };
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual(made);
      // Said once more by somebody who did not see it yet.
      expect(await putThrough(MIXED, wet, ["t4"])).toEqual({ error: null });
      const final = (await knockoutMatches(MIXED)).find((m) => m.round === 2)!;
      await ds.delete("matches", final.id);
      expect(await asked()).toEqual([["Semi-final 2", "t4"]]);
      // Made with New match it is a final too.
      const hand = await newMatch("t4", "t1");
      expect(await asked()).toEqual([]);
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual({ error: "The next match is made with T4. Delete it first." });
      await ds.delete("matches", hand);
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual({ error: null });
    });

    /** Said a while after what happened before. */
    const says = (id: string, team: string) => {
      vi.setSystemTime(Date.now() + 60_000);
      return putThrough(MIXED, id, [team]);
    };
    /** Rain on both semi-finals, T1 v T3 and T2 v T4. */
    async function bothWashedOut() {
      await playedGroups();
      await createNextRound(MIXED);
      const semis = await knockoutMatches(MIXED);
      for (const m of semis) await ds.update("matches", m.id, RAIN);
      return ["t1", "t2"].map((t) => semis.find((m) => m.team1_id === t)!.id) as [string, string];
    }

    it("goes by the final that was made with New match, whatever was said before", async () => {
      const wet = await washedOut();
      await says(wet, "t4");
      await newMatch("t1", "t2");
      expect(await next()).toMatchObject({ kind: "waiting", undecided: [] });
      // The match's page still says T4: that can be put right.
      expect(await says(wet, "t2")).toEqual({ error: null });
      expect(await through(wet)).toMatchObject({ team_ids: ["t2"] });
      expect(await next()).toMatchObject({ kind: "waiting", undecided: [] });
    });

    it("goes by it also when somebody who did not see it answers later", async () => {
      const [one] = await bothWashedOut();
      await newMatch("t1", "t2");
      expect([await says(one, "t1"), await through(one)]).toMatchObject([{ error: null }, { team_ids: ["t1"] }]);
      expect(await next()).toMatchObject({ kind: "waiting", undecided: [] });
    });

    it.each([
      ["after the other was put through", true],
      ["before anybody was put through", false],
    ])("does not take the match for the third place for the final, played %s", async (_, before) => {
      const [one, two] = await bothWashedOut();
      if (before) for (const [id, team] of [[one, "t1"], [two, "t2"]] as const) await says(id, team);
      await wonBy(await newMatch("t3", "t4"), "t4");
      // T2 cannot come.
      for (const [id, team] of [[one, "t1"], [two, "t4"]] as const) expect(await says(id, team)).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "knockout", label: "Final", matches: [{ home: "T1", away: "T4" }] });
    });

    it("is asked anew when the organisers have it played again", async () => {
      const wet = await washedOut();
      await says(wet, "t4");
      const before = await ds.getById("live_state", wet);
      const again = await newMatch("t4", "t2");
      expect([await through(wet), await next()]).toMatchObject([null, { kind: "waiting" }]);
      // A page that is open somewhere reads the match again.
      expect((await ds.getById("live_state", wet))!.match_rev).not.toEqual(before!.match_rev);
      await ds.update("matches", again, RAIN);
      expect(await asked()).toEqual([["Semi-final 2"]]);
    });

    it("stands against a match that a player of the side left out makes", async () => {
      const wet = await washedOut();
      await says(wet, "t4");
      const player = "550e8400-e29b-41d4-a716-446655440003";
      await ds.insert("team_players", [{ id: "p2", team_id: "t2", user_id: player }]);
      state.userId = player;
      const mine = (team2Id: string) => createMatch({ title: "", matchFormat: "T20", oversPerInnings: 20, team1Id: "t2", team2Id, tournamentId: MIXED, scheduledAt: "2026-07-20T10:00:00.000Z" });
      for (const team of ["t1", "t4"]) expect(await mine(team)).toEqual({ data: null, error: "Only the tournament's organisers add matches to its knockout" });
      // A knockout made before it was kept when: they may, as before, but take nothing back.
      await ds.update("tournaments", MIXED, { knockout_made_at: null });
      expect((await mine("t4")).error).toBeNull();
      expect(await through(wet)).toMatchObject({ team_ids: ["t4"] });
    });

    it("makes the final with the one who was chosen last, also when two organisers tap at once", async () => {
      const wet = await washedOut();
      await putThrough(MIXED, wet, ["t2"]);
      // As for real: one after the other in the database too.
      Object.assign(ds, { firestore: serializableFirestore(ds) });
      const [said] = await Promise.all([putThrough(MIXED, wet, ["t4"]), createNextRound(MIXED)]);
      const on = said.error ? "t2" : "t4";
      expect(said.error).toBe(on === "t2" ? "The final is made with T2. Delete it first." : null);
      expect(await through(wet)).toMatchObject({ team_ids: [on] });
      expect((await knockoutMatches(MIXED)).filter((m) => m.round === 2)).toMatchObject([{ team1_id: "t1", team2_id: on }]);
      await ds.delete("matches", (await knockoutMatches(MIXED)).find((m) => m.round === 2)!.id);
      expect(await Promise.all(["t2", "t4"].map((t) => putThrough(MIXED, wet, [t])))).toEqual([{ error: null }, { error: null }]);
      expect((await next())?.undecided).toMatchObject([{ chosen: [expect.stringMatching(/^t[24]$/)] }]);
    });

    it("asks about each, one after the other, with its name", async () => {
      await playedGroups();
      await createNextRound(MIXED);
      const semis = await knockoutMatches(MIXED);
      for (const m of semis) await ds.update("matches", m.id, m.team1_id === "t1" ? RAIN : { ...RAIN, status: "completed", result_type: "tie" });
      expect((await next())!.undecided.map((m) => [m.label, m.ended, m.teams.map((t) => t.name)])).toEqual([["Semi-final 1", "Abandoned", ["T1", "T3"]], ["Semi-final 2", "Tied", ["T2", "T4"]]]);
      const [one, two] = ["t1", "t2"].map((t) => semis.find((m) => m.team1_id === t)!.id);
      await putThrough(MIXED, one!, ["t3"]);
      expect([(await next())!.kind, await asked()]).toEqual(["undecided", [["Semi-final 1", "t3"], ["Semi-final 2"]]]);
      await putThrough(MIXED, two!, ["t2"]);
      expect(await next()).toMatchObject({ kind: "knockout", matches: [{ home: "T2", away: "T3" }] });
      expect(await asked()).toEqual([["Semi-final 1", "t3"], ["Semi-final 2", "t2"]]);
    });

    it("takes two put through from one round into the next, beside those who had a bye", async () => {
      await playedGroups();
      await createNextRound(MIXED, { qualifiersPerGroup: 3 });
      for (const m of await knockoutMatches(MIXED)) await ds.update("matches", m.id, RAIN);
      const [one, two] = (await next())!.undecided;
      expect([one, two].map((m) => [m!.label, ...m!.teams.map((t) => t.name)])).toEqual([["First round 1", "T4", "T6"], ["First round 2", "T3", "T5"]]);
      await putThrough(MIXED, one!.id, ["t6"]);
      await putThrough(MIXED, two!.id, ["t3"]);
      expect(await next()).toMatchObject({ kind: "knockout", label: "Semi-final", matches: [{ home: "T1", away: "T6" }, { home: "T2", away: "T3" }] });
      await createNextRound(MIXED);
      const made = async (id: string, team: string) => (await putThrough(MIXED, id, [team])).error;
      expect(await made(one!.id, "t4")).toBe("The next match is made with T6. Delete it first.");
      expect(await made(two!.id, "t5")).toBe("The next match is made with T3. Delete it first.");
      // Only that one of the two that is deleted can be with the other side.
      await ds.delete("matches", (await knockoutMatches(MIXED)).find((m) => m.round === 2 && m.team1_id === "t1")!.id);
      expect(await made(two!.id, "t5")).toBe("The next match is made with T3. Delete it first.");
      expect(await made(one!.id, "t4")).toBeNull();
      expect(await next()).toMatchObject({ kind: "knockout", matches: [{ home: "T1", away: "T4" }] });
    });

    it("asks who gets the cup, which two can share", async () => {
      const wet = await washedOut();
      await putThrough(MIXED, wet, ["t2"]);
      await createNextRound(MIXED);
      const final = (await knockoutMatches(MIXED)).find((m) => m.round === 2)!;
      await ds.update("matches", final.id, RAIN);
      expect(await next()).toMatchObject({ kind: "undecided", undecided: [{ id: final.id, label: "Final", final: true, chosen: [] }] });
      expect(await putThrough(MIXED, final.id, ["t2"])).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "complete", message: "T2 won the tournament.", undecided: [{ chosen: ["t2"] }] });
      expect(await putThrough(MIXED, final.id, ["t2", "t1"])).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "complete", message: "T1 and T2 share the cup.", undecided: [{ chosen: ["t1", "t2"] }] });
      expect(await through(final.id)).toEqual({ team_ids: ["t1", "t2"], cup: true, at: expect.any(String) });
      // They play it after all.
      const replay = await newMatch("t1", "t2");
      expect(await next()).toMatchObject({ kind: "waiting", undecided: [] });
      expect(await putThrough(MIXED, final.id, ["t1"])).toEqual({ error: "There is nothing to choose for this match now" });
      // The cup is shared no more, on its page either.
      expect(await through(final.id)).toBeNull();
      await wonBy(replay, "t1");
      expect(await next()).toMatchObject({ kind: "complete", message: "T1 won the tournament.", undecided: [] });
    });

    it("asks it of a final made with New match too, also of two whose match their group lacked", async () => {
      await lackingOne();
      await semisWon(idsOf(await knockoutMatches(MIXED)));
      const final = await newMatch("t1", "t4");
      expect(await next()).toMatchObject({ kind: "waiting" });
      await ds.update("matches", final, RAIN);
      expect(await next()).toMatchObject({ kind: "undecided", undecided: [{ id: final, label: "Final", final: true }] });
      expect(await putThrough(MIXED, final, ["t4"])).toEqual({ error: null });
      expect(await next()).toMatchObject({ kind: "complete", message: "T4 won the tournament." });
    });

    it("takes nobody else's word, and no other side", async () => {
      const wet = await washedOut();
      for (const sides of [[], ["t1"], ["t2", "t4"]]) expect(await putThrough(MIXED, wet, sides)).toEqual({ error: "Choose one of the two sides" });
      const none = { error: "There is nothing to choose for this match now" };
      const others = await ds.query("matches", []);
      const [group, elsewhere] = [others.find((m) => m.tournament_id === MIXED && m.stage === "group")!, others.find((m) => m.tournament_id !== MIXED)!];
      for (const m of [group, elsewhere]) expect(await putThrough(MIXED, m.id, [String(m.team1_id)])).toEqual(none);
      expect(await putThrough(MIXED, "nothing", ["t2"])).toEqual(none);
      const other = "550e8400-e29b-41d4-a716-446655440003";
      state.userId = other;
      expect((await putThrough(MIXED, wet, ["t2"])).error).toMatch(/^Only tournament organisers/);
      state.userId = null;
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual({ error: "You must be logged in" });
      state.userId = ORGANISER;
      await ds.update("tournaments", MIXED, { status: "completed" });
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual(none);
      expect(await through(wet)).toBeNull();
      // Who runs its club organises it as well, though all of it is somebody else's.
      await ds.insert("clubs", [{ id: "club", name: "Club", owner_id: other }]);
      await ds.update("tournaments", MIXED, { status: "ongoing", club_id: "club" });
      state.userId = other;
      expect(await putThrough(MIXED, wet, ["t2"])).toEqual({ error: null });
    });

    it("looks at the match once more as it is saved", async () => {
      const wet = await washedOut();
      const save = (tournamentId = MIXED) => applyMatchChange({ ds, db: null, uid: ORGANISER }, wet, { kind: "put_through", tournamentId, teamIds: ["t2"], cup: false, at: "2026-07-20" });
      const none = { refused: "There is nothing to choose for this match now" };
      expect(await save(KNOCKOUT)).toEqual(none);
      for (const since of [{ status: "live" }, { status: "completed", result_type: "win", winning_team_id: "t4" }]) {
        await ds.update("matches", wet, { ...RAIN, ...since });
        expect(await save()).toEqual(none);
      }
      await ds.update("matches", wet, RAIN);
      expect([await save(), await through(wet)]).toEqual([{ refused: null }, { team_ids: ["t2"], cup: false, at: "2026-07-20" }]);
    });
  });

  it("goes on without a team that came late, and not with one that has left", async () => {
    await createNextRound(KNOCKOUT);
    const [bye, home] = (await seedsKept(KNOCKOUT)) as string[];
    const [first] = await knockoutMatches();
    await ds.update("matches", first!.id, { status: "completed", result_type: "win", winning_team_id: home });
    await ds.insert("tournament_registrations", [{ id: "late", tournament_id: KNOCKOUT, team_id: "late", status: "confirmed", registered_at: "2026-12-01T00:00:00.000Z" }]);
    const final = (await previewNextRound(KNOCKOUT)).data;
    expect(final).toMatchObject({ kind: "knockout", label: "Final" });
    // Neither has a match yet, so they can still be taken out.
    const entries = await ds.query("tournament_registrations", [{ field: "tournament_id", op: "==", value: KNOCKOUT }]);
    for (const e of entries) if (["late", bye].includes(e.team_id as string)) await ds.update("tournament_registrations", e.id, { status: "rejected" });
    const changed = { kind: "invalid", message: "The teams no longer match the first round; schedule the next match by hand" };
    expect((await previewNextRound(KNOCKOUT)).data).toMatchObject(changed);
    // Made before its teams were kept: its match is called "First round", and was not the final.
    await ds.update("tournaments", KNOCKOUT, { knockout_seeds: null });
    expect((await previewNextRound(KNOCKOUT)).data).toMatchObject(changed);
  });
});
