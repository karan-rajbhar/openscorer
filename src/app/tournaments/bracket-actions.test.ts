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
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { createMatch } from "~/app/matches/mutations";
import { overridePointsTableEntry } from "./actions";
import { createNextRound, previewNextRound } from "./bracket-actions";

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
    state.userId = null;
    expect((await createNextRound(KNOCKOUT)).error).toBe("You must be logged in");
  });

  it("explains why a league gets no rounds", async () => {
    const league = await previewNextRound("850e8400-e29b-41d4-a716-446655440001", {});
    expect(league.error).toBe("Only tournament organisers can create rounds");
    state.userId = "550e8400-e29b-41d4-a716-446655440001";
    const res = await previewNextRound("850e8400-e29b-41d4-a716-446655440001");
    expect(res.data).toMatchObject({ kind: "invalid" });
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

  it("does not take a match of the groups, rained off and played late, for the final of the same two", async () => {
    await playedGroups();
    const its = (await ds.query("matches", [{ field: "tournament_id", op: "==", value: MIXED }])).find((m) => [m.team1_id, m.team2_id].sort().join() === "t1,t4")!;
    await ds.update("matches", its.id, { status: "abandoned", result_type: "no_result", winning_team_id: null });
    await createNextRound(MIXED);
    await wonBy(await newMatch("t1", "t4"), "t4");
    for (const m of await knockoutMatches(MIXED)) await wonBy(m.id, [m.team1_id, m.team2_id].includes("t1") ? "t1" : "t4");
    // The two are level in their group: either can be the better seed.
    expect((await next())?.matches.map((m) => [m.home, m.away].sort())).toEqual([["T1", "T4"]]);
    expect((await createNextRound(MIXED)).data).toEqual({ count: 1, label: "Final" });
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
