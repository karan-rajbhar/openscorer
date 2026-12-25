import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// As it does for real: nothing after it runs.
vi.mock("next/navigation", () => ({
  redirect: (page: string) => {
    throw new Error(page);
  },
}));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));
vi.mock("~/lib/firebase/server-ds", () => ({ serverDataSource: () => ds }));

import { createClub, createSeason, inductHallOfFame } from "~/app/clubs/actions";
import { createMatch } from "~/app/matches/mutations";
import { createPlayersQuick, createTeam, createTeamQuick } from "~/app/teams/actions";
import {
  createTournament,
  createTournamentTeam,
  generateTournamentFixtures,
  updateTournament,
} from "~/app/tournaments/actions";
import { createNextRound } from "~/app/tournaments/bracket-actions";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { ACCOUNT_USAGE } from "~/lib/firebase/rpc/allowance";
import { TURNS } from "~/lib/firebase/rpc/turns";
import { serverClientFor } from "~/lib/firebase/server-client";
import { serializableFirestore } from "~/test/serializable-firestore";
import { asFormData, fieldsOf, formOfTournament, newForm } from "../../mobile/src/tournaments/form";

const CUP = "850e8400-e29b-41d4-a716-446655440000";
const REQUEST = "1766000000000_ab12cd3";
const SIDES = ["a", "b", "c", "d", "e", "f"];

let ds: MemoryDataSource;

function signIn(id: string) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
}

beforeEach(() => {
  ds = new MemoryDataSource({
    users: ["org", "other"].map((id) => ({ id, full_name: `${id} Test` })),
    clubs: [{ id: "club", name: "Club", owner_id: "org" }],
    club_memberships: [
      { id: "cm", club_id: "club", user_id: "other", role: "admin", status: "active" },
    ],
    tournaments: [
      { id: CUP, name: "Cup", created_by: "org", club_id: "club", status: "upcoming" },
    ],
    teams: SIDES.map((id) => ({ id, name: `Side ${id}`, created_by: "org", club_id: "club", roster: [] })),
    tournament_registrations: SIDES.map((team_id) => ({
      id: `reg-${team_id}`,
      tournament_id: CUP,
      team_id,
      status: "confirmed",
    })),
  });
  // Its transactions run one at a time, as Firestore's do. A write takes a
  // moment, so that who comes second looks before the first has written.
  Object.assign(ds, { firestore: serializableFirestore(ds) });
  const insert = ds.insert.bind(ds);
  ds.insert = async (...args) => {
    await new Promise((done) => setTimeout(done, 3));
    return insert(...args);
  };
  signIn("org");
});

const form = (fields: Record<string, string | undefined>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) data.set(k, v);
  return data;
};
type Made = { id?: string; error?: string };
/** The page an action goes on to, as the app is told it; or what it answers. */
const pageOf = (work: Promise<unknown>): Promise<Made> =>
  work.then(
    (answer) => ({ error: (answer as { error?: string }).error }),
    (page: Error) => ({ id: page.message.split(/[/?]/)[2] }),
  );
const idOf = (made: { data?: unknown; error?: string | null }): Made =>
  made.error ? { error: made.error } : { id: (made.data as { id: string }).id };

/** Everything that can be made, by whom it is asked for and in which request. */
const THINGS = {
  "a team": {
    table: "teams",
    counted: "team",
    make: (request?: string) =>
      pageOf(createTeam(form({ name: "Hawks", request_id: request }))),
  },
  "a team by its name": {
    table: "teams",
    counted: "team",
    make: async (request?: string) => idOf(await createTeamQuick("Hawks", "HAW", request)),
  },
  "a tournament's team": {
    table: "teams",
    counted: "team",
    make: async (request?: string) => {
      const { team, error } = await createTournamentTeam(CUP, "Hawks", "HAW", request);
      return idOf({ data: team, error });
    },
  },
  "a club": {
    table: "clubs",
    counted: "club",
    make: (request?: string) =>
      pageOf(createClub(form({ name: "Hawks", request_id: request }))),
  },
  "a tournament": {
    table: "tournaments",
    counted: "tournament",
    make: (request?: string) =>
      pageOf(createTournament(form({ name: "Hawks", request_id: request }))),
  },
  "a match": {
    table: "matches",
    counted: "match",
    make: async (request?: string) =>
      idOf(
        await createMatch(
          { title: "", matchFormat: "T20", oversPerInnings: 20, team1Id: "a", team2Id: "b", clubId: "club" },
          request,
        ),
      ),
  },
};

const counts = async (who = "org") =>
  ((await ds.getById(ACCOUNT_USAGE, who))?.counts ?? {}) as Record<string, number>;

describe.each(Object.entries(THINGS))("%s", (what, { table, counted, make }) => {
  let before: number;
  const made = () => ds.all(table).length - before;
  beforeEach(() => {
    before = ds.all(table).length;
  });

  it("is made once when no answer came and it is asked for again", async () => {
    const first = await make(REQUEST);
    expect(first).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(await make(REQUEST)).toEqual(first);
    expect(made()).toBe(1);
    expect((await counts())[counted]).toBe(1);
  });

  it("is made once when the second tap comes while it is being made", async () => {
    const [first, second] = await Promise.all([make(REQUEST), make(REQUEST)]);
    expect(first.id).toBeTruthy();
    expect(second).toEqual(first);
    expect(made()).toBe(1);
    expect((await counts())[counted]).toBe(1);
    expect(ds.all(TURNS)).toEqual([]);
  });

  it("is not given to somebody else who sends the same request", async () => {
    const first = await make(REQUEST);
    signIn("other");
    const theirs = await make(REQUEST);
    expect(theirs).not.toEqual(first);
    // One of this name is in the tournament already, and they are told so.
    expect(made()).toBe(what === "a tournament's team" ? 1 : 2);
  });

  it("is made each time by a request without an id, as from the site", async () => {
    await make();
    if (what === "a tournament's team") return;
    await make();
    expect(made()).toBe(2);
  });

  it("is not made for an id that is none", async () => {
    for (const request of ["x y", "short", "a/../../b/c/d/e", "x".repeat(65)]) {
      expect((await make(request)).error).toMatch(/went wrong/);
    }
    expect(made()).toBe(0);
    expect(await counts()).toEqual({});
  });
});

describe("what belongs to it", () => {
  const joined = (table: string, key: string, id: string) =>
    ds.query(table, [{ field: key, op: "==", value: id }]);

  it("is there once, and in the squad's list, when two came at once", async () => {
    const [{ id }] = await Promise.all([THINGS["a team"].make(REQUEST), THINGS["a team"].make(REQUEST)]);
    expect(await joined("team_players", "team_id", id!)).toHaveLength(1);
    expect((await ds.getById("teams", id!))!.roster).toHaveLength(1);

    const [club] = await Promise.all([THINGS["a club"].make(REQUEST), THINGS["a club"].make(REQUEST)]);
    expect(await joined("club_memberships", "club_id", club.id!)).toMatchObject([
      { user_id: "org", role: "owner" },
    ]);

    const [entered] = await Promise.all([
      THINGS["a tournament's team"].make("1766000000000_other01"),
      THINGS["a tournament's team"].make("1766000000000_other01"),
    ]);
    expect(await joined("tournament_registrations", "team_id", entered.id!)).toHaveLength(1);
    expect((await counts()).entry).toBe(1);
  });

  it("is made good when the first try stopped half way", async () => {
    const { id } = await THINGS["a team"].make(REQUEST);
    for (const row of await joined("team_players", "team_id", id!)) await ds.delete("team_players", row.id);
    await THINGS["a team"].make(REQUEST);
    expect(await joined("team_players", "team_id", id!)).toMatchObject([
      { user_id: "org", role_in_team: "captain" },
    ]);

    const club = await THINGS["a club"].make(REQUEST);
    for (const row of await joined("club_memberships", "club_id", club.id!)) await ds.delete("club_memberships", row.id);
    await THINGS["a club"].make(REQUEST);
    expect(await joined("club_memberships", "club_id", club.id!)).toHaveLength(1);

    // Made, and not yet entered.
    const other = "1766000000000_other01";
    const team = await createTeamQuick("Kites", "KIT", other);
    const entered = await createTournamentTeam(CUP, "Kites", "KIT", other);
    expect(entered).toMatchObject({ team: { id: team.data!.id }, status: "confirmed", error: null });
  });
});

describe("a tournament's club", () => {
  const cup = (clubId: string) => fieldsOf({ ...newForm("2026-12-23", clubId), name: "Hawks" });
  const send = (clubId: string) =>
    pageOf(createTournament(asFormData({ ...cup(clubId), request_id: REQUEST })));
  beforeEach(() =>
    ds.insert("clubs", [
      { id: "second", name: "Second", owner_id: "org" },
      { id: "theirs", name: "Theirs", owner_id: "other" },
    ]),
  );

  it.each([["", "club"], ["club", "second"], ["club", ""]])(
    "is the one chosen last, when no answer came (%j, then %j)",
    async (first, last) => {
      const { id } = await send(first);
      // As the app does then: it asks again, and what is there gets the new words.
      expect(await send(last)).toEqual({ id });
      expect(await updateTournament(id!, asFormData(cup(last)))).toEqual({ success: true });
      expect((await ds.getById("tournaments", id!))!.club_id).toBe(last || null);
    },
  );

  it("stays when the tournament is changed, also by who made it and does not run the club", async () => {
    await ds.update("tournaments", CUP, { club_id: "theirs" });
    const stored = (await ds.getById("tournaments", CUP)) as never;
    const fields = fieldsOf(formOfTournament(stored));
    expect(fields.club_id).toBe("theirs");
    const app = asFormData({ ...fields, venue: "Mill Lane" });
    // The site's form asks for no club.
    const site = asFormData({ ...fields, venue: "Hill Road" });
    site.delete("club_id");
    for (const sent of [app, site]) {
      expect(await updateTournament(CUP, sent)).toEqual({ success: true });
      expect(await ds.getById("tournaments", CUP)).toMatchObject({ venue: sent.get("venue"), club_id: "theirs" });
    }
  });

  it("is only one that the organiser runs", async () => {
    expect(await updateTournament(CUP, form({ name: "New name", club_id: "theirs" }))).toEqual({
      error: "Only the club's admins can add tournaments to it",
    });
    expect(await ds.getById("tournaments", CUP)).toMatchObject({ name: "Cup", club_id: "club" });
  });
});

describe("a season or an honour, which goes without a request id", () => {
  const season = (name: string, current = true) => createSeason("club", name, null, null, current);
  const honour = (more = {}) =>
    inductHallOfFame("club", { playerId: "other", category: "record", title: "Record", seasonOrYear: "2026", recordMetric: "148*", ...more });

  it("is there once when it is asked for again, and whoever asks is told", async () => {
    expect(await season("Winter 2026")).toEqual({ success: true });
    for (const again of ["Winter 2026", " winter 2026 "]) {
      expect(await season(again, false)).toEqual({ error: "This club already has a season called Winter 2026" });
    }
    expect(ds.all("club_seasons")).toMatchObject([{ name: "Winter 2026", is_current: true }]);

    expect(await honour()).toEqual({ success: true });
    for (const again of [{}, { title: " record ", seasonOrYear: "2026 " }]) {
      expect(await honour(again)).toEqual({ error: "This player already has this honour" });
    }
    expect(ds.all("club_hall_of_fame")).toHaveLength(1);
    expect((await counts()).entry).toBe(2);
  });

  it("is there once when the second tap comes while it is being made", async () => {
    await Promise.all([season("2026"), season("2026"), honour(), honour()]);
    expect(ds.all("club_seasons")).toHaveLength(1);
    expect(ds.all("club_hall_of_fame")).toHaveLength(1);
    expect(ds.all(TURNS)).toEqual([]);
  });

  it("is another one with another name, year, figure or player", async () => {
    await season("2026");
    expect(await season("2027")).toEqual({ success: true });
    await honour();
    for (const other of [{ title: "Champion" }, { seasonOrYear: "2027" }, { seasonOrYear: null }, { recordMetric: "1,420 runs" }, { playerId: "org" }]) {
      expect(await honour(other)).toEqual({ success: true });
    }
  });
});

describe("a pasted list of names", () => {
  it("makes each player once when two people send it for one team at once", async () => {
    const send = (who: string, request: string) => {
      signIn(who);
      return createPlayersQuick("a", ["Imran Qureshi", "Sandeep Patil"], request);
    };
    const [first, second] = await Promise.all([send("org", REQUEST), send("other", "1766000000000_other01")]);
    expect(first.data!.added).toHaveLength(2);
    expect(second.data).toEqual(first.data);
    expect((await ds.getById("teams", "a"))!.roster).toHaveLength(2);
    expect(ds.all("users").filter((u) => u.is_placeholder)).toHaveLength(2);
    expect(ds.all(TURNS)).toEqual([]);
  });
});

describe("a tournament's matches", () => {
  const inCup = () => ds.query("matches", [{ field: "tournament_id", op: "==", value: CUP }]);

  it("are made once when two ask at once", async () => {
    const make = () => generateTournamentFixtures(CUP, "2027-01-02T04:30:00.000Z");
    const [first, second] = await Promise.all([make(), make()]);
    expect(first).toEqual({ success: true, count: 15 });
    expect(second).toEqual({ error: "Every pair of teams already has a fixture." });
    expect(await inCup()).toHaveLength(15);
    expect((await counts()).fixture).toBe(15);
  });

  it("are made once by two organisers, a round too", async () => {
    await ds.update("tournaments", CUP, { tournament_format: "knockout" });
    const first = createNextRound(CUP, {}, "2027-01-02T04:30:00.000Z");
    signIn("other");
    const second = createNextRound(CUP, {}, "2027-01-02T04:30:00.000Z");
    const answers = await Promise.all([first, second]);
    const { count } = answers.find((a) => a.data)!.data!;
    expect(answers.find((a) => a.error)!.error).toMatch(/still to finish/);
    expect(await inCup()).toHaveLength(count);
  });

  it("wait for nobody whose server stopped long ago", async () => {
    await ds.insert(TURNS, [{ id: `matches-${CUP}`, until: Date.now() - 1 }]);
    expect(await generateTournamentFixtures(CUP)).toEqual({ success: true, count: 15 });
    expect(ds.all(TURNS)).toEqual([]);
  });

  it("are nobody else's to hold up", async () => {
    signIn("stranger");
    await generateTournamentFixtures(CUP);
    await createNextRound(CUP);
    expect(ds.writesByTable[TURNS]).toBeUndefined();
  });
});
