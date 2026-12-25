import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { rescheduleMatch, rescheduleMatches } from "~/app/matches/reschedule";
import { createMatch, deleteMatch } from "~/app/matches/mutations";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { DAILY_LIMITS } from "~/lib/firebase/rpc/allowance";
import { acceptInvitations } from "~/lib/firebase/rpc/access";
import { serverClientFor } from "~/lib/firebase/server-client";
import { invalidateMatchCache } from "~/lib/match-cache";
import {
  completeTournament,
  deleteTournament,
  generateTournamentFixtures,
  overridePointsTableEntry,
  reopenTournament,
  updateRegistrationStatus,
  updateTournament,
} from "./actions";
import { createNextRound, putThrough } from "./bracket-actions";
import {
  addTournamentScorer,
  getInvitedTournamentScorers,
  getTournamentScorers,
  inviteTournamentScorer,
  removeTournamentScorer,
  takeTournamentScorerInviteBack,
} from "./scorers";

const START = "2026-11-01T04:30:00.000Z";
const NEW = "new@mail.example";
/** The rounds of a knockout are made for ids like the real ones only. */
const KNOCKOUT = "850e8400-e29b-41d4-a716-4466554400aa";
const TEAMS = ["lions", "tigers", "hawks", "bears"];
/** One after the other on one day. */
const PLAN = { every: "once", minutes: 45, pitches: 1 } as const;

let ds: MemoryDataSource;

function signIn(id: string | null) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      id
        ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser)
        : null,
  });
}

beforeEach(() => {
  vi.mocked(invalidateMatchCache).mockClear();
  ds = new MemoryDataSource({
    users: [
      ...["org", "mina", "noor", "cap"].map((id) => ({ id, full_name: `${id} Test`, username: id })),
      { id: "squad", full_name: "Squad Only", is_placeholder: true },
      { id: "gone", full_name: "Former player", is_former: true },
    ],
    tournaments: [
      { id: "cup", name: "Kettle Cup", created_by: "org", status: "ongoing", tournament_format: "league" },
      { id: KNOCKOUT, name: "Kettle Knockout", created_by: "org", status: "ongoing", tournament_format: "knockout", scorer_ids: ["mina"] },
    ],
    teams: TEAMS.map((id) => ({ id, name: id, created_by: "cap", captain_id: "cap" })),
    tournament_registrations: ["cup", KNOCKOUT].flatMap((of) =>
      TEAMS.map((team_id) => ({ id: `${of}-${team_id}`, tournament_id: of, team_id, status: "confirmed" }))),
    tournament_standings: [{ id: "s1", tournament_id: "cup", team_id: "lions", points: 2 }],
    matches: [
      { id: "m1", title: "Lions vs Tigers", tournament_id: "cup", team1_id: "lions", team2_id: "tigers", status: "scheduled", created_by: "org", match_admins: ["org"] },
      { id: "m2", title: "Hawks vs Bears", tournament_id: "cup", team1_id: "hawks", team2_id: "bears", status: "completed", created_by: "org", match_admins: ["org"] },
    ],
  });
  signIn("org");
});

const scorersOf = async (match: string) => (await ds.getById("matches", match))!.match_admins;
const matchesOf = async (tournament: string) =>
  (await ds.query("matches", [{ field: "tournament_id", op: "==", value: tournament }])).filter((m) => m.status === "scheduled");

describe("the scorers of a tournament", () => {
  it("are put on its list and taken off it, and its matches follow", async () => {
    expect(await getTournamentScorers("cup")).toEqual({ data: [], error: null });
    expect(await addTournamentScorer("cup", "noor")).toEqual({ success: true, error: null });
    expect(await addTournamentScorer("cup", "mina")).toEqual({ success: true, error: null });
    expect((await getTournamentScorers("cup")).data?.map((u) => u.full_name)).toEqual(["noor Test", "mina Test"]);
    expect(await scorersOf("m1")).toEqual(["org", "noor", "mina"]);
    expect(await scorersOf("m2")).toEqual(["org"]);
    // Pages that show the match ask for it again.
    expect(invalidateMatchCache).toHaveBeenCalledTimes(2);
    expect(invalidateMatchCache).toHaveBeenCalledWith("m1");

    expect(await removeTournamentScorer("cup", "noor")).toEqual({ success: true, error: null });
    expect((await getTournamentScorers("cup")).data?.map((u) => u.id)).toEqual(["mina"]);
    expect(await scorersOf("m1")).toEqual(["org", "mina"]);
  });

  it("are people with an account", async () => {
    for (const who of ["squad", "gone", "nobody"]) {
      expect(await addTournamentScorer("cup", who)).toEqual({ success: false, error: "Player not found" });
    }
    expect(await scorersOf("m1")).toEqual(["org"]);
    expect((await getTournamentScorers("nowhere")).error).toBe("Tournament not found");
  });

  it("are in every match made later, however it is made", async () => {
    await addTournamentScorer("cup", "mina");
    const made = await createMatch({
      title: "",
      matchFormat: "T20",
      oversPerInnings: 20,
      team1Id: "lions",
      team2Id: "hawks",
      tournamentId: "cup",
    });
    expect(await scorersOf(made.data!.id as string)).toEqual(["org", "mina"]);

    // All but the one that was played.
    for (const { id } of await matchesOf("cup")) await ds.delete("matches", id);
    expect(await generateTournamentFixtures("cup", START, "day", PLAN)).toMatchObject({ success: true });
    expect((await matchesOf("cup")).map((m) => m.match_admins)).toEqual(Array(5).fill(["org", "mina"]));

    expect((await createNextRound(KNOCKOUT, {}, START, PLAN)).error).toBeNull();
    expect((await matchesOf(KNOCKOUT)).map((m) => m.match_admins)).toEqual(Array(2).fill(["org", "mina"]));
  });
});

describe("somebody invited to score a tournament by email", () => {
  it("gets a message to share, and is listed until they sign in", async () => {
    expect(await inviteTournamentScorer(` ${NEW.toUpperCase()} `, "cup")).toEqual({
      success: true,
      status: "invited",
      message: "Invite saved. Send them the message below.",
      shareEmail: NEW,
    });
    expect(await inviteTournamentScorer(NEW, "cup")).toMatchObject({ status: "already_invited", shareEmail: NEW });
    const { data } = await getInvitedTournamentScorers("cup");
    expect(data).toEqual([{ id: expect.any(String), email: NEW, created_at: expect.any(String) }]);

    await acceptInvitations(ds, NEW, "noor");
    expect(await getInvitedTournamentScorers("cup")).toEqual({ data: [], error: null });
    expect(await scorersOf("m1")).toEqual(["org", "noor"]);
    // Too late to take it back: now they are taken off the list.
    expect(await takeTournamentScorerInviteBack(data![0]!.id, "cup")).toEqual({
      error: "They have signed in meanwhile and can score this tournament.",
    });
  });

  it("scores nothing once it is taken back", async () => {
    await inviteTournamentScorer(NEW, "cup");
    const [invite] = (await getInvitedTournamentScorers("cup")).data!;
    expect(await takeTournamentScorerInviteBack(invite!.id, "cup")).toEqual({ error: null });
    expect(await getInvitedTournamentScorers("cup")).toEqual({ data: [], error: null });
    await acceptInvitations(ds, NEW, "noor");
    expect(await scorersOf("m1")).toEqual(["org"]);
  });

  it("is put on the list at once when they are here, and it says so", async () => {
    await ds.insert("users_private", [{ id: "mina", email: "mina@mail.example" }]);
    const answers = [
      await inviteTournamentScorer("mina@mail.example", "cup"),
      await inviteTournamentScorer("mina@mail.example", "cup"),
    ];
    expect(answers).toEqual([
      { success: true, status: "added_scorer", message: "mina Test can now score every match of this tournament.", shareEmail: null },
      { success: true, status: "already_scorer", message: "mina Test can already score every match of this tournament.", shareEmail: null },
    ]);
    expect(invalidateMatchCache).toHaveBeenCalledExactlyOnceWith("m1");
  });

  it("counts towards the invites of a day", async () => {
    await ds.insert("account_usage", [
      { id: "org", day: new Date().toISOString().slice(0, 10), counts: { invite: DAILY_LIMITS.invite } },
    ]);
    expect((await inviteTournamentScorer(NEW, "cup")).error).toMatch(/today's limit/);
    expect(ds.all("invitations")).toEqual([]);
  });
});

describe("who scores a tournament but does not organise it", () => {
  const form = new FormData();
  form.set("name", "Another name");
  form.set("match_format", "T20");
  const NOT_THEIRS: [string, () => Promise<unknown>][] = [
    ["put somebody on the list", () => addTournamentScorer("cup", "noor")],
    ["take somebody off it", () => removeTournamentScorer("cup", "mina")],
    ["invite somebody to it", () => inviteTournamentScorer("else@mail.example", "cup")],
    ["see who is invited", () => getInvitedTournamentScorers("cup")],
    ["take an invite back", () => takeTournamentScorerInviteBack("i1", "cup")],
    ["delete a match", () => deleteMatch("m1", "Lions vs Tigers")],
    ["change when a match is played", () => rescheduleMatch("m1", { scheduledAt: START })],
    ["change its times", () => rescheduleMatches("cup", [{ id: "m1", at: START }])],
    ["make a match in it", () => createMatch({ title: "", matchFormat: "T20", oversPerInnings: 20, team1Id: "lions", team2Id: "hawks", tournamentId: "cup" })],
    ["make its fixtures", () => generateTournamentFixtures("cup", START)],
    ["make the next round", () => createNextRound(KNOCKOUT)],
    ["say who goes through", () => putThrough(KNOCKOUT, "m1", ["lions"])],
    ["change its details", () => updateTournament("cup", form)],
    ["end it", () => completeTournament("cup")],
    ["open it again", () => reopenTournament("cup")],
    ["delete it", () => deleteTournament("cup")],
    ["change its teams", () => updateRegistrationStatus("cup-lions", "cup", "rejected")],
    ["change its points table", () => overridePointsTableEntry("cup", "lions", 5)],
  ];

  it.each(NOT_THEIRS)("cannot %s", async (_, attempt) => {
    await addTournamentScorer("cup", "mina");
    await ds.insert("invitations", [
      { id: "i1", email: NEW, invited_by: "org", status: "pending", accepted_by: null, scorer_tournament_ids: ["cup"] },
    ]);
    expect(await scorersOf("m1")).toEqual(["org", "mina"]);
    const kept = () => ["users", "tournaments", "tournament_registrations", "tournament_standings", "matches", "invitations"].map((t) => structuredClone(ds.all(t)));
    const before = kept();
    for (const who of ["mina", "noor", null]) {
      signIn(who);
      expect(await attempt()).toMatchObject({ error: expect.stringMatching(/./) });
      expect(kept()).toEqual(before);
    }
  });
});
