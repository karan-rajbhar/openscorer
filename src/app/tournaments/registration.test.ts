import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import {
  ACCOUNT_USAGE,
  BLOCKED_MESSAGE,
  DAILY_LIMITS,
  limitMessage,
} from "~/lib/firebase/rpc/allowance";
import { serverClientFor } from "~/lib/firebase/server-client";
import { createMatch } from "~/app/matches/mutations";
import {
  completeTournament,
  createTournament,
  createTournamentTeam,
  deleteTournament,
  generateTournamentFixtures,
  getRegistrableTeams,
  registerTeamForTournament,
  reopenTournament,
  updateRegistrationStatus,
  updateTournament,
} from "./actions";

let ds: MemoryDataSource;

function signIn(id: string, isBlocked?: () => Promise<boolean>) {
  state.client = serverClientFor({
    ds,
    db: null,
    isBlocked,
    getUser: async () =>
      ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
}

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [
      { id: "org", full_name: "Organiser" },
      { id: "cap", full_name: "Captain" },
      { id: "plr", full_name: "Player" },
    ],
    tournaments: [
      { id: "tour", name: "Summer Cup", created_by: "org", club_id: null },
    ],
    teams: [
      { id: "lions", name: "Lions", created_by: "cap", captain_id: "cap" },
      { id: "tigers", name: "Tigers", created_by: "org", captain_id: "org" },
    ],
    team_players: [{ id: "tp1", team_id: "lions", user_id: "plr" }],
  });
});

/** Puts teams in the tournament: the Lions' captain asks, the rest are the organiser's. */
async function enter(...teams: string[]) {
  for (const team of teams) {
    signIn(team === "lions" ? "cap" : "org");
    await registerTeamForTournament("tour", team);
  }
  signIn("org");
  const asked = await registrationOf("lions");
  if (asked) {
    await updateRegistrationStatus(asked.id as string, "tour", "confirmed");
  }
}

const registrationOf = async (teamId: string) =>
  (await ds.query("tournament_registrations", [
    { field: "team_id", op: "==", value: teamId },
  ]))[0];

const standingOf = async (teamId: string) =>
  (await ds.query("tournament_standings", [
    { field: "team_id", op: "==", value: teamId },
  ]))[0];

describe("createTournamentTeam", () => {
  const teamsNamed = (name: string) =>
    ds.query("teams", [{ field: "name", op: "==", value: name }]);

  it("makes an organiser's team and puts it in the points table", async () => {
    signIn("org");
    const res = await createTournamentTeam("tour", "Hawks", "HAW");
    expect(res).toMatchObject({
      team: { name: "Hawks", short_name: "HAW" },
      status: "confirmed",
      error: null,
    });
    expect(await registrationOf(res.team!.id)).toMatchObject({
      id: res.entryId,
      status: "confirmed",
    });
    expect(await standingOf(res.team!.id)).toBeDefined();
  });

  it("sends a request for anyone else's new team", async () => {
    signIn("plr");
    const res = await createTournamentTeam("tour", "Hawks", "HAW");
    expect(res).toMatchObject({ status: "pending", error: null });
    expect(await registrationOf(res.team!.id)).toMatchObject({
      status: "pending",
    });
  });

  it("makes no team for a tournament that is over", async () => {
    await ds.update("tournaments", "tour", { status: "completed" });
    signIn("org");
    const res = await createTournamentTeam("tour", "Hawks", "HAW");
    expect(res).toEqual({ team: null, error: "This tournament is over" });
    expect(await teamsNamed("Hawks")).toHaveLength(0);
  });

  it("makes no second team of a name already in the tournament", async () => {
    signIn("org");
    await createTournamentTeam("tour", "Hawks", "HAW");
    const res = await createTournamentTeam("tour", " hawks ", "HWK");
    expect(res).toEqual({
      team: null,
      error: "Hawks is already in this tournament. Use another name.",
    });
    expect(await teamsNamed("hawks")).toHaveLength(0);
  });

  it("makes no team without a name", async () => {
    signIn("org");
    const res = await createTournamentTeam("tour", "  ");
    expect(res.team).toBeNull();
    expect(res.error).toBeTruthy();
  });
});

describe("registerTeamForTournament", () => {
  it("keeps a captain's request waiting, out of the points table", async () => {
    signIn("cap");
    const res = await registerTeamForTournament("tour", "lions");
    const { id: entryId } = (await registrationOf("lions"))!;
    expect(res).toEqual({ success: true, status: "pending", entryId });
    expect(await registrationOf("lions")).toMatchObject({ status: "pending" });

    // Another team's confirmation recalculates the table: still not there.
    signIn("org");
    await registerTeamForTournament("tour", "tigers");
    expect(await standingOf("tigers")).toBeDefined();
    expect(await standingOf("lions")).toBeUndefined();
  });

  it("adds an organiser's team straight away", async () => {
    signIn("org");
    const res = await registerTeamForTournament("tour", "tigers");
    const { id: entryId } = (await registrationOf("tigers"))!;
    expect(res).toEqual({ success: true, status: "confirmed", entryId });
    expect(await registrationOf("tigers")).toMatchObject({ status: "confirmed" });
    expect(await standingOf("tigers")).toBeDefined();
  });

  it("keeps an organiser from entering a team they do not run", async () => {
    signIn("org");
    const res = await registerTeamForTournament("tour", "lions");
    expect(res.error).toMatch(/only the people who run this team/i);
    expect(await registrationOf("lions")).toBeUndefined();
    // Nor by hosting a match with it.
    await registerTeamForTournament("tour", "tigers");
    const match = await createMatch({
      title: "",
      matchFormat: "T20",
      oversPerInnings: 20,
      team1Id: "lions",
      team2Id: "tigers",
      tournamentId: "tour",
      scheduledAt: "2026-11-01T10:00:00.000Z",
    });
    expect(match.error).toBe("Team 1 is not registered in this tournament.");
    expect(await ds.query("matches", [])).toEqual([]);
  });

  it("offers an organiser their own teams and those that asked before", async () => {
    signIn("org");
    const names = async () =>
      (await getRegistrableTeams("tour")).data.map((t) => t.name);
    expect(await names()).toEqual(["Tigers"]);

    await enter("lions");
    const reg = await registrationOf("lions");
    await updateRegistrationStatus(reg!.id as string, "tour", "rejected");
    expect(await names()).toEqual(["Lions", "Tigers"]);
    expect(await registerTeamForTournament("tour", "lions")).toEqual({
      success: true,
      status: "confirmed",
      entryId: reg!.id,
    });

    signIn("cap");
    expect((await getRegistrableTeams("tour")).data).toEqual([]);
  });

  it("refuses someone who only plays for the team", async () => {
    signIn("plr");
    const res = await registerTeamForTournament("tour", "lions");
    expect(res).toEqual({
      error: "You can only register teams that you represent or manage.",
    });
    expect(await registrationOf("lions")).toBeUndefined();
  });

  it("puts a request in the table once the organisers confirm it", async () => {
    signIn("cap");
    await registerTeamForTournament("tour", "lions");
    const reg = await registrationOf("lions");
    signIn("org");
    expect(
      await updateRegistrationStatus(reg!.id as string, "tour", "confirmed"),
    ).toEqual({ success: true });
    expect(await standingOf("lions")).toBeDefined();
  });

  it("does not let a waiting team play tournament matches", async () => {
    signIn("cap");
    await registerTeamForTournament("tour", "lions");
    signIn("org");
    await registerTeamForTournament("tour", "tigers");
    const res = await createMatch({
      title: "",
      matchFormat: "T20",
      oversPerInnings: 20,
      team1Id: "tigers",
      team2Id: "lions",
      tournamentId: "tour",
      scheduledAt: "2026-11-01T10:00:00.000Z",
    });
    expect(res.error).toBe(
      "The selected opponent team is not registered in this tournament.",
    );
  });
});

describe("updateRegistrationStatus", () => {
  it("lets only the registration's own organisers confirm or reject it", async () => {
    // "plr" organises a tournament of their own, and the captain's request
    // waits in Summer Cup.
    await ds.insert("tournaments", [
      { id: "other", name: "Other Cup", created_by: "plr", club_id: null },
    ]);
    signIn("cap");
    await registerTeamForTournament("tour", "lions");
    const reg = await registrationOf("lions");

    signIn("plr");
    for (const status of ["confirmed", "rejected"] as const) {
      expect(
        await updateRegistrationStatus(reg!.id as string, "other", status),
      ).toEqual({
        error: "Only tournament organizers can approve or reject registrations.",
      });
    }
    expect(await registrationOf("lions")).toMatchObject({
      status: "pending",
      tournament_id: "tour",
    });
    expect((await registrationOf("lions"))!.approved_by ?? null).toBeNull();
  });

  it("refuses a status other than confirmed or rejected", async () => {
    signIn("cap");
    await registerTeamForTournament("tour", "lions");
    const reg = await registrationOf("lions");
    signIn("org");
    expect(
      await updateRegistrationStatus(
        reg!.id as string,
        "tour",
        "withdrawn" as "confirmed",
      ),
    ).toEqual({ error: "Unknown registration status" });
    expect(await registrationOf("lions")).toMatchObject({ status: "pending" });
  });
});

describe("a rejected registration", () => {
  it("lets the team register again, keeping one row", async () => {
    signIn("cap");
    await registerTeamForTournament("tour", "lions");
    const reg = await registrationOf("lions");
    signIn("org");
    await updateRegistrationStatus(reg!.id as string, "tour", "rejected");

    signIn("cap");
    expect(await registerTeamForTournament("tour", "lions")).toEqual({
      success: true,
      status: "pending",
      entryId: reg!.id,
    });
    const rows = await ds.query("tournament_registrations", [
      { field: "team_id", op: "==", value: "lions" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: reg!.id, status: "pending" });

    // A team already in (or waiting) is not registered twice.
    expect(await registerTeamForTournament("tour", "lions")).toEqual({
      error: "This team is already registered",
    });
  });

  it("takes a team rejected after confirmation out of the points table", async () => {
    signIn("org");
    await registerTeamForTournament("tour", "tigers");
    expect(await standingOf("tigers")).toBeDefined();
    const reg = await registrationOf("tigers");
    await updateRegistrationStatus(reg!.id as string, "tour", "rejected");
    expect(await standingOf("tigers")).toBeUndefined();

    // Added again by the organisers: straight back in.
    expect(await registerTeamForTournament("tour", "tigers")).toEqual({
      success: true,
      status: "confirmed",
      entryId: reg!.id,
    });
    expect(await standingOf("tigers")).toBeDefined();
  });
});

describe("tournament rules", () => {
  it("stores the overs chosen when the tournament is created", async () => {
    signIn("org");
    const fd = new FormData();
    fd.set("name", "Ten over cup");
    fd.set("match_format", "T10");
    fd.set("overs_per_innings", "10");
    fd.set("last_man_stands", "true");
    expect(await createTournament(fd)).toBeUndefined();
    const [created] = await ds.query("tournaments", [
      { field: "name", op: "==", value: "Ten over cup" },
    ]);
    expect(created).toMatchObject({
      match_format: "T10",
      overs_per_innings: 10,
      last_man_stands: true,
      status: "upcoming",
    });
  });

  it("refuses overs out of range", async () => {
    signIn("org");
    const fd = new FormData();
    fd.set("name", "Long cup");
    fd.set("overs_per_innings", "80");
    expect(await createTournament(fd)).toEqual({
      error: "Overs must be between 1 and 50",
    });
  });

  it("lets the organisers set the status and keeps the wickets when not sent", async () => {
    await ds.update("tournaments", "tour", { wickets_per_innings: 8 });
    signIn("org");
    const fd = new FormData();
    fd.set("name", "Summer Cup");
    fd.set("status", "ongoing");
    expect(await updateTournament("tour", fd)).toEqual({ success: true });
    expect(await ds.getById("tournaments", "tour")).toMatchObject({
      status: "ongoing",
      wickets_per_innings: 8,
      overs_per_innings: 20,
    });

    fd.set("status", "finished");
    expect(await updateTournament("tour", fd)).toEqual({
      error: "Unknown tournament status",
    });
  });

  it("works the table out again when the format changes, as a league does not count its final", async () => {
    signIn("org");
    await ds.update("tournaments", "tour", { tournament_format: "mixed" });
    const match = { tournament_id: "tour", team1_id: "tigers", team2_id: "lions", status: "completed", result_type: "win", winning_team_id: "tigers" };
    await ds.insert("matches", [
      { id: "m", ...match, stage: "group", group_name: "A", created_at: "2026-07-01T10:00:00.000Z" },
      { id: "f", ...match, stage: "knockout", round: 1, created_at: "2026-07-02T10:00:00.000Z" },
    ]);
    const fd = new FormData();
    fd.set("name", "Summer Cup");
    fd.set("tournament_format", "league");
    expect(await updateTournament("tour", fd)).toEqual({ success: true });
    expect(await standingOf("tigers")).toMatchObject({ matches_played: 1, points: 2 });
    fd.set("tournament_format", "mixed");
    await updateTournament("tour", fd);
    expect(await standingOf("tigers")).toMatchObject({ matches_played: 2, points: 4 });
  });

  it("refuses an end date before the start and an unknown format", async () => {
    signIn("org");
    const fd = new FormData();
    fd.set("name", "Backwards cup");
    fd.set("start_date", "2026-12-10");
    fd.set("end_date", "2026-12-01");
    expect(await createTournament(fd)).toEqual({
      error: "The end date is before the start date",
    });

    fd.delete("end_date");
    fd.set("tournament_format", "swiss");
    expect(await createTournament(fd)).toEqual({
      error: "Unknown tournament format",
    });
    expect(await updateTournament("tour", fd)).toEqual({
      error: "Unknown tournament format",
    });
    expect(await ds.query("tournaments", [])).toHaveLength(1);
  });
});

describe("a completed tournament", () => {
  it("takes no new registrations or generated fixtures", async () => {
    signIn("org");
    await registerTeamForTournament("tour", "tigers");
    await ds.insert("teams", [{ id: "hawks", name: "Hawks", created_by: "org" }]);
    await registerTeamForTournament("tour", "hawks");
    await ds.update("tournaments", "tour", { status: "completed" });

    const over = { error: "This tournament is over" };
    expect(await registerTeamForTournament("tour", "lions")).toEqual(over);
    signIn("cap");
    expect(await registerTeamForTournament("tour", "lions")).toEqual(over);
    signIn("org");
    expect(
      await generateTournamentFixtures("tour", "2026-11-01T04:30:00.000Z"),
    ).toEqual(over);
    expect(await registrationOf("lions")).toBeUndefined();
    expect(
      await ds.query("matches", [{ field: "tournament_id", op: "==", value: "tour" }]),
    ).toEqual([]);
  });

  it("is opened again without undoing what somebody else changed", async () => {
    signIn("org");
    expect(await completeTournament("tour")).toEqual({ success: true });
    const changed = { name: "Winter Cup", venue: "Mill Lane", end_date: "2026-12-30" };
    await ds.update("tournaments", "tour", changed);

    signIn("cap");
    expect((await reopenTournament("tour")).error).toMatch(/only tournament organizers/i);
    expect(await ds.getById("tournaments", "tour")).toMatchObject({ status: "completed" });
    signIn("org");
    expect(await reopenTournament("tour")).toEqual({ success: true });
    expect(await ds.getById("tournaments", "tour")).toMatchObject({ ...changed, status: "ongoing" });
  });
});

describe("generateTournamentFixtures", () => {
  it("starts at the organiser's chosen time, one round a day", async () => {
    await ds.insert("teams", [
      { id: "hawks", name: "Hawks", created_by: "org" },
    ]);
    await enter("lions", "tigers", "hawks");
    const first = "2026-11-01T04:30:00.000Z"; // 10:00 in India
    const res = await generateTournamentFixtures("tour", first);
    expect(res).toMatchObject({ success: true, count: 3 });

    const fixtures = await ds.query("matches", [
      { field: "tournament_id", op: "==", value: "tour" },
    ]);
    const times = fixtures.map((m) => String(m.scheduled_at)).sort();
    expect(times[0]).toBe(first);
    for (const t of times) {
      // Whole days after the first match, never midnight UTC.
      const days = (Date.parse(t) - Date.parse(first)) / 86_400_000;
      expect(Number.isInteger(days)).toBe(true);
    }
  });

  it("puts a round a week apart when asked, on the first match's weekday", async () => {
    await ds.insert("teams", [
      { id: "hawks", name: "Hawks", created_by: "org" },
    ]);
    await enter("lions", "tigers", "hawks");
    const first = "2026-11-22T04:30:00.000Z"; // a Sunday, 10:00 in India
    expect(await generateTournamentFixtures("tour", first, "week")).toMatchObject({
      success: true,
      count: 3,
    });
    const fixtures = await ds.query("matches", [
      { field: "tournament_id", op: "==", value: "tour" },
    ]);
    const gaps = fixtures
      .map((m) => (Date.parse(String(m.scheduled_at)) - Date.parse(first)) / 86_400_000)
      .sort((a, b) => a - b);
    // Three teams: three rounds of one match, a week apart.
    expect(gaps).toEqual([0, 7, 14]);
  });

  describe("made again, or for a team that came late", () => {
    const FIRST = "2026-11-01T04:30:00.000Z";
    const AGAIN = "2026-12-06T04:30:00.000Z";
    const day = (days: number) => new Date(Date.parse(AGAIN) + days * 86_400_000).toISOString();
    const fixtures = () =>
      ds.query("matches", [{ field: "tournament_id", op: "==", value: "tour" }]);
    /** Their ids are in another order than they came in: the database gives them by id. */
    async function league(...teams: string[]) {
      await ds.insert("teams", teams.map((id) => ({ id, name: id, created_by: "org" })));
      await ds.insert("tournament_registrations", teams.map((id, i) => ({
        id: `r-${id}`, tournament_id: "tour", team_id: id, status: "confirmed", registered_at: `2026-10-0${i + 1}T10:00:00.000Z`,
      })));
      signIn("org");
      expect(await generateTournamentFixtures("tour", FIRST)).toMatchObject({ success: true });
    }

    it("is played on the day that was chosen, whichever match it is", async () => {
      await league("f", "b", "d", "a", "e", "c");
      for (const { id, title } of await fixtures()) {
        await ds.delete("matches", id);
        expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ success: true, count: 1 });
        const made = (await fixtures()).find((m) => m.title === title);
        // The same round of the league, by its name.
        expect([title, made?.scheduled_at]).toEqual([title, AGAIN]);
        await ds.update("matches", made!.id, { scheduled_at: FIRST });
      }
    });

    it("is made with its second meeting, where everyone meets everyone twice", async () => {
      await ds.update("tournaments", "tour", { tournament_format: "round_robin" });
      await league("f", "b", "d", "a");
      const all = await fixtures();
      expect(all).toHaveLength(12);
      // The second half after the first, a round a day, home and away swapped.
      const at = (home: unknown, away: unknown) => all.find((m) => m.team1_id === home && m.team2_id === away)!;
      const round = (m: Doc) => Number(/\(Round (\d+)\)$/.exec(String(m.title))![1]);
      for (const m of all) {
        const [first, second] = [m, at(m.team2_id, m.team1_id)].sort((x, y) => round(x) - round(y));
        expect(round(second!) - round(first!)).toBe(3);
        expect(m.scheduled_at).toBe(new Date(Date.parse(FIRST) + (round(m) - 1) * 86_400_000).toISOString());
      }
      expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ error: "Every pair of teams already has both its fixtures." });
      for (const { id, title } of all) {
        await ds.delete("matches", id);
        expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ success: true, count: 1 });
        expect((await fixtures()).find((m) => m.title === title)?.scheduled_at).toBe(AGAIN);
      }
    });

    it("gets the second half where only the first was made", async () => {
      await league("f", "b", "d");
      await ds.update("tournaments", "tour", { tournament_format: "round_robin" });
      expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ success: true, count: 3 });
      const second = (await fixtures()).filter((m) => String(m.scheduled_at) >= AGAIN);
      expect(second.map((m) => m.scheduled_at).sort()).toEqual([0, 1, 2].map(day));
    });

    it("begins on the day that was chosen, and leaves no round free", async () => {
      await league("f", "b", "d", "a", "e", "c");
      await ds.insert("teams", [{ id: "late", name: "late", created_by: "org" }]);
      await registerTeamForTournament("tour", "late");
      expect(await generateTournamentFixtures("tour", AGAIN, "week")).toEqual({ success: true, count: 6 });
      const its = (await fixtures()).filter((m) => [m.team1_id, m.team2_id].includes("late"));
      expect(its.map((m) => m.scheduled_at).sort()).toEqual([0, 7, 14, 21, 28, 35].map(day));
    });

    it("makes one that was lacking once, when the final is played already", async () => {
      await league("f", "b", "d", "a");
      const [gone, ...played] = await fixtures();
      await ds.delete("matches", gone!.id);
      for (const { id } of played) await ds.update("matches", id, { status: "completed", result_type: "win", created_at: "2026-07-01T10:00:00.000Z" });
      await ds.insert("matches", [{ id: "final", tournament_id: "tour", team1_id: "f", team2_id: "b", stage: "knockout", round: 1, status: "completed", result_type: "win", created_at: "2026-07-05T10:00:00.000Z", actual_end_time: "2026-07-06T13:00:00.000Z" }]);
      expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ success: true, count: 1 });
      expect(await generateTournamentFixtures("tour", AGAIN)).toEqual({ error: "Every pair of teams already has a fixture." });
      expect(await fixtures()).toHaveLength(7);
    });
  });

  describe("with a timetable", () => {
    const FIRST = "2026-11-01T04:30:00.000Z";
    const at = (minutes: number) =>
      new Date(Date.parse(FIRST) + minutes * 60_000).toISOString();
    const made = async () =>
      (await ds.query("matches", [{ field: "tournament_id", op: "==", value: "tour" }]))
        .map((m) => `${String(m.scheduled_at)} ${String(m.venue)}`)
        .sort();
    beforeEach(async () => {
      await ds.insert("teams", ["hawks", "owls"].map((id) => ({ id, name: id, created_by: "org" })));
      await enter("lions", "tigers", "hawks", "owls");
    });

    it("plays all of it on one morning, one after the other", async () => {
      await ds.update("tournaments", "tour", { venue: "Mill Lane" });
      expect(
        await generateTournamentFixtures("tour", FIRST, "day", { every: "once", minutes: 45, pitches: 1 }),
      ).toEqual({ success: true, count: 6 });
      expect(await made()).toEqual([0, 45, 90, 135, 180, 225].map((m) => `${at(m)} Mill Lane`));
    });

    it("says on which of the pitches, at the ground or without one", async () => {
      await ds.update("tournaments", "tour", { venue: "Mill Lane" });
      const plan = { every: "once", minutes: 60, pitches: 2 } as const;
      await generateTournamentFixtures("tour", FIRST, "day", plan);
      expect(await made()).toEqual(
        [0, 60, 120].flatMap((m) => [`${at(m)} Mill Lane, pitch 1`, `${at(m)} Mill Lane, pitch 2`]),
      );
      for (const { id } of await ds.query("matches", [])) await ds.delete("matches", id);
      await ds.update("tournaments", "tour", { venue: null });
      await generateTournamentFixtures("tour", FIRST, "day", plan);
      expect((await made())[0]).toBe(`${at(0)} Pitch 1`);
    });

    it("plays both meetings, the second after the first, and nobody twice at once", async () => {
      await ds.update("tournaments", "tour", { tournament_format: "round_robin", venue: "Mill Lane" });
      const plan = { every: "once", minutes: 60, pitches: 2 } as const;
      expect(await generateTournamentFixtures("tour", FIRST, "day", plan)).toEqual({ success: true, count: 12 });
      const all = await ds.query("matches", []);
      expect(await made()).toEqual([0, 60, 120, 180, 240, 300].flatMap((m) => [`${at(m)} Mill Lane, pitch 1`, `${at(m)} Mill Lane, pitch 2`]));
      const round = (m: Doc) => Number(/\(Round (\d+)\)$/.exec(String(m.title))![1]);
      for (const m of all) {
        const other = all.find((o) => o.team1_id === m.team2_id && o.team2_id === m.team1_id)!;
        // The second half has the higher rounds.
        expect(String(other.scheduled_at) > String(m.scheduled_at)).toBe(round(other) > round(m));
        const same = all.filter((o) => o.scheduled_at === m.scheduled_at).flatMap((o) => [o.team1_id, o.team2_id]);
        expect(new Set(same).size).toBe(4);
      }
    });

    it("plays so many a day, every week", async () => {
      await generateTournamentFixtures("tour", FIRST, "week", { every: "week", minutes: 60, pitches: 1, perDay: 3 });
      const week = 7 * 24 * 60;
      expect(await made()).toEqual([0, 60, 120, week, week + 60, week + 120].map((m) => `${at(m)} null`));
    });

    it("begins each week at the same hour by the clock of whoever makes it", async () => {
      // From half past five in the morning in London, a week before summer time ends there.
      await generateTournamentFixtures("tour", "2026-10-18T04:30:00.000Z", "week", { every: "week", minutes: 60, pitches: 1, perDay: 3, zone: "Europe/London" });
      expect((await made()).filter((_, i) => i % 3 === 0)).toEqual(["2026-10-18T04:30:00.000Z null", "2026-10-25T05:30:00.000Z null"]);
    });

    it("takes none that cannot be played", async () => {
      const plan = { every: "once", minutes: 45, pitches: 1 } as const;
      for (const wrong of [
        { ...plan, minutes: 0 },
        { ...plan, minutes: "45" },
        { ...plan, pitches: 9 },
        { ...plan, pitches: 1.5 },
        { ...plan, perDay: 0 },
        { ...plan, every: "hour" },
        { ...plan, zone: { a: 1 } },
        "soon",
      ])
        expect(await generateTournamentFixtures("tour", FIRST, "day", wrong as never)).toEqual({
          error: expect.any(String),
        });
      expect(await made()).toEqual([]);
    });
  });

  it("makes none for a blocked account, or past the day's limit", async () => {
    await enter("lions", "tigers");
    const first = "2026-11-01T04:30:00.000Z";
    signIn("org", async () => true);
    expect(await generateTournamentFixtures("tour", first)).toEqual({
      error: BLOCKED_MESSAGE,
    });
    signIn("org");
    const day = new Date().toISOString().slice(0, 10);
    await ds.delete(ACCOUNT_USAGE, "org");
    await ds.insert(ACCOUNT_USAGE, [
      { id: "org", day, counts: { fixture: DAILY_LIMITS.fixture } },
    ]);
    expect(await generateTournamentFixtures("tour", first)).toEqual({
      error: limitMessage("fixture"),
    });
    expect(await ds.query("matches", [])).toEqual([]);
  });

  it("refuses an unreadable start", async () => {
    signIn("org");
    expect(await generateTournamentFixtures("tour", "not a date")).toEqual({
      error: "Pick the first match's day and time",
    });
  });

  it("takes the tournament's rules as the match wizard does, once", async () => {
    // An older tournament keeps its overs in custom_overs only.
    await ds.update("tournaments", "tour", {
      match_format: "Custom",
      overs_per_innings: null,
      custom_overs: 10,
      wickets_per_innings: 8,
    });
    await enter("lions", "tigers");
    const first = "2026-11-01T04:30:00.000Z";
    expect(await generateTournamentFixtures("tour", first)).toMatchObject({
      success: true,
      count: 1,
    });
    const fixtures = () =>
      ds.query("matches", [{ field: "tournament_id", op: "==", value: "tour" }]);
    expect(await fixtures()).toEqual([
      expect.objectContaining({
        match_format: "T10",
        overs_per_innings: 10,
        wickets_per_innings: 8,
      }),
    ]);

    // A stale page or a second organiser: no fixture twice.
    expect(await generateTournamentFixtures("tour", first)).toEqual({
      error: "Every pair of teams already has a fixture.",
    });
    expect(await fixtures()).toHaveLength(1);
  });
});

describe("deleteTournament", () => {
  it("deletes the fixtures that never started and keeps the rest as standalone matches", async () => {
    await ds.insert("teams", [{ id: "hawks", name: "Hawks", created_by: "org" }]);
    await enter("lions", "tigers", "hawks");
    await generateTournamentFixtures("tour", "2026-11-01T04:30:00.000Z");
    const [done, started, unplayed] = await ds.query("matches", [
      { field: "tournament_id", op: "==", value: "tour" },
    ]);
    const client = state.client as ReturnType<typeof serverClientFor>;
    await client
      .from("matches")
      .update({
        status: "completed",
        result_type: "win",
        winning_team_id: done!.team1_id as string,
      })
      .eq("id", done!.id);
    // Started, then put back to "scheduled": its innings keep it.
    await ds.insert("innings", [
      { id: "inn1", match_id: started!.id, team_id: started!.team1_id, innings_number: 1 },
    ]);
    await ds.insert("invitations", [
      { id: "inv1", scorer_match_ids: [unplayed!.id, "other"], scorer_tournament_ids: ["tour", "next"] },
    ]);

    expect(await deleteTournament("tour")).toEqual({ success: true });

    expect(await ds.getById("tournaments", "tour")).toBeNull();
    expect(await ds.getById("matches", unplayed!.id)).toBeNull();
    for (const kept of [done!, started!]) {
      expect(await ds.getById("matches", kept.id)).toMatchObject({
        tournament_id: null,
      });
    }
    expect(await ds.getById("invitations", "inv1")).toMatchObject({
      scorer_match_ids: ["other"],
      scorer_tournament_ids: ["next"],
    });
    expect(ds.all("tournament_standings")).toEqual([]);
    expect(ds.all("tournament_registrations")).toEqual([]);
  });
});
