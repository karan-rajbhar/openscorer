/**
 * Who scores every match of a tournament (`tournaments.scorer_ids`). The
 * matches name them themselves, so what is held here is that they do: those
 * that are there, those made later, and whatever two people do at one moment.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CANNOT_BE_ADDED } from "~/lib/blocks/store";
import { inEveryOrder } from "~/test/in-every-order";
import { serializableFirestore } from "~/test/serializable-firestore";
import type { AppUser } from "../auth-types";
import { MemoryDataSource, type DataSource, type Doc } from "../datasource";
import { serverClientFor } from "../server-client";
import { acceptInvitations, inviteEmail, invitedToMatch, revokeInvitation, takeInviteBack } from "./access";
import { rewriteUserReferences } from "./profiles";
import { changeTournamentScorer, inviteTournamentScorer } from "./tournament-scorers";

const match = (id: string, more: object = {}): Doc => ({
  id,
  tournament_id: "cup",
  club_id: null,
  status: "scheduled",
  created_by: "org",
  match_admins: ["org"],
  ...more,
});
const seed = (): Record<string, Doc[]> => ({
  users: ["org", "admin", "member", "mina", "noor", "cap"].map((id) => ({ id, full_name: `${id} Test` })),
  clubs: [{ id: "club", name: "Harbour CC", owner_id: "owner" }],
  club_memberships: [
    { id: "a", club_id: "club", user_id: "admin", role: "admin", status: "active" },
    { id: "b", club_id: "club", user_id: "member", role: "member", status: "active" },
  ],
  tournaments: [
    { id: "cup", name: "Kettle Cup", created_by: "org", club_id: "club" },
    { id: "other", name: "Other Cup", created_by: "org", club_id: null },
  ],
  matches: [
    match("next"),
    match("live", { status: "live" }),
    // A captain made this one.
    match("caps", { created_by: "cap", match_admins: ["cap"] }),
    match("over", { status: "completed" }),
    match("rained", { status: "abandoned" }),
    match("elsewhere", { tournament_id: "other" }),
    match("friendly", { tournament_id: null }),
  ],
});
/** The same, once Mina is on the list. */
const withMina = (): Record<string, Doc[]> => {
  const { tournaments, matches, ...rest } = seed();
  return {
    ...rest,
    tournaments: tournaments!.map((t) => (t.id === "cup" ? { ...t, scorer_ids: ["mina"] } : t)),
    matches: matches!.map((m) =>
      ["next", "live", "caps"].includes(m.id) ? { ...m, match_admins: [m.created_by, "mina"] } : m,
    ),
  };
};
const store = (tables = seed()) => {
  const ds = new MemoryDataSource(tables);
  return Object.assign(ds, { firestore: serializableFirestore(ds) });
};

const listOf = async (ds: DataSource) => ((await ds.getById("tournaments", "cup"))?.scorer_ids ?? []) as string[];
const scorersOf = async (ds: DataSource) =>
  Object.fromEntries((await ds.query("matches", [])).map((m) => [m.id, m.match_admins]));

let ds: MemoryDataSource;
beforeEach(() => {
  ds = store();
});

describe("somebody put on a tournament's list", () => {
  it("scores every match of it that is not over", async () => {
    const { already, matches } = await changeTournamentScorer(ds, "cup", "mina", true, "org");
    expect(already).toBe(false);
    expect(matches).toEqual(["next", "live", "caps"]);
    expect(await listOf(ds)).toEqual(["mina"]);
    expect(await scorersOf(ds)).toEqual({
      next: ["org", "mina"],
      live: ["org", "mina"],
      caps: ["cap", "mina"],
      over: ["org"],
      rained: ["org"],
      elsewhere: ["org"],
      friendly: ["org"],
    });
  });

  it("is out of them again when taken off it, but never out of one they made", async () => {
    for (const id of ["mina", "cap"]) await changeTournamentScorer(ds, "cup", id, true, "org");
    // Over by then: what was, was.
    await ds.update("matches", "next", { status: "completed" });
    await changeTournamentScorer(ds, "cup", "cap", false, "admin");
    const { matches } = await changeTournamentScorer(ds, "cup", "mina", false, "admin");
    expect(matches).toEqual(["live", "caps"]);
    expect(await listOf(ds)).toEqual([]);
    expect(await scorersOf(ds)).toMatchObject({
      next: ["org", "mina", "cap"],
      live: ["org"],
      caps: ["cap"],
    });
  });

  it("changes nothing when it is sent a second time", async () => {
    for (const scores of [true, false]) {
      await changeTournamentScorer(ds, "cup", "mina", scores, "org");
      const { writes } = ds;
      expect(await changeTournamentScorer(ds, "cup", "mina", scores, "org")).toEqual({ already: true, matches: [] });
      expect(ds.writes).toBe(writes);
    }
  });

  it("is finished by asking again when a server stopped half way", async () => {
    for (const scores of [true, false]) {
      vi.spyOn(ds, "query").mockRejectedValueOnce(new Error("the server stopped"));
      await expect(changeTournamentScorer(ds, "cup", "mina", scores, "org")).rejects.toThrow("stopped");
      expect((await listOf(ds)).includes("mina")).toBe(scores);
      expect((await changeTournamentScorer(ds, "cup", "mina", scores, "org")).matches).toHaveLength(3);
      expect(await scorersOf(ds)).toMatchObject({ next: scores ? ["org", "mina"] : ["org"] });
    }
  });

  it("goes through a long league a portion at a time", async () => {
    const many = Array.from({ length: 45 }, (_, i) => match(`m${i}`));
    const long = store({ ...seed(), matches: many });
    const portions = vi.spyOn((long as unknown as { firestore: { runTransaction: () => unknown } }).firestore, "runTransaction");
    expect((await changeTournamentScorer(long, "cup", "mina", true, "org")).matches).toHaveLength(45);
    // The list itself, then 20, 20 and 5 matches.
    expect(portions).toHaveBeenCalledTimes(4);
    expect(Object.values(await scorersOf(long))).toEqual(many.map(() => ["org", "mina"]));
  });

  it("is not put there by somebody they blocked", async () => {
    await ds.insert("blocks", [{ id: "mina", user_id: "mina", ids: ["org"] }]);
    await expect(changeTournamentScorer(ds, "cup", "mina", true, "org")).rejects.toThrow(CANNOT_BE_ADDED);
    expect(await listOf(ds)).toEqual([]);
    expect(await scorersOf(ds)).toMatchObject({ next: ["org"] });
    // Nor put into more of its matches, where they blocked them later.
    await changeTournamentScorer(ds, "cup", "mina", true, "admin");
    await asked(ds).from("matches").insert({ ...made, id: "final" });
    await expect(changeTournamentScorer(ds, "cup", "mina", true, "org")).rejects.toThrow(CANNOT_BE_ADDED);
    expect(await scorersOf(ds)).toMatchObject({ next: ["org", "mina"], final: ["org"] });
  });

  it("is put there by the tournament's organisers alone", async () => {
    await changeTournamentScorer(ds, "cup", "mina", true, "org");
    const before = await scorersOf(ds);
    // On the list themselves, only in the club, scoring a match of it, a stranger, signed out.
    for (const by of ["mina", "member", "cap", "stranger", null]) {
      await expect(changeTournamentScorer(ds, "cup", "noor", true, by)).rejects.toThrow("organisers");
      await expect(changeTournamentScorer(ds, "cup", "mina", false, by)).rejects.toThrow("organisers");
    }
    await expect(changeTournamentScorer(ds, "gone", "mina", true, "org")).rejects.toThrow("organisers");
    expect(await listOf(ds)).toEqual(["mina"]);
    expect(await scorersOf(ds)).toEqual(before);
    for (const by of ["admin", "owner"]) {
      await changeTournamentScorer(ds, "cup", "noor", true, by);
      expect(await listOf(ds)).toEqual(["mina", "noor"]);
      await changeTournamentScorer(ds, "cup", "noor", false, by);
    }
  });
});

describe("a player who turns out to be somebody else", () => {
  it("is on the list as that one, once, and so in its matches", async () => {
    await changeTournamentScorer(ds, "cup", "noor", true, "org");
    await rewriteUserReferences(ds, "noor", "nora");
    expect(await listOf(ds)).toEqual(["nora"]);
    expect(await scorersOf(ds)).toMatchObject({ next: ["org", "nora"], caps: ["cap", "nora"] });
    // Two who were both on it are one now.
    await changeTournamentScorer(ds, "cup", "mina", true, "org");
    await rewriteUserReferences(ds, "nora", "mina", { merge: true });
    expect(await listOf(ds)).toEqual(["mina"]);
    expect(await scorersOf(ds)).toMatchObject({ next: ["org", "mina"], live: ["org", "mina"], caps: ["cap", "mina"] });
  });
});

/** Every match that is not over names who made it and who is on the list. */
async function agrees(after: DataSource) {
  const list = (await listOf(after)) as string[];
  const open = (await after.query("matches", [{ field: "tournament_id", op: "==", value: "cup" }])).filter(
    (m) => m.status === "scheduled" || m.status === "live",
  );
  for (const m of open) {
    expect([m.id, [...(m.match_admins as string[])].sort()]).toEqual([m.id, [m.created_by, ...list].sort()]);
  }
}

const change = (id: string, scores: boolean, by = "org") => (on: DataSource) =>
  changeTournamentScorer(on, "cup", id, scores, by);

describe("two changes at one moment", () => {
  it.each([
    ["two people put on it", seed, change("mina", true), change("noor", true, "admin"), ["mina", "noor"]],
    ["one put on, one taken off", withMina, change("noor", true), change("mina", false, "admin"), ["noor"]],
    ["one person, twice", seed, change("mina", true), change("mina", true, "admin"), ["mina"]],
  ])("both hold, in every match: %s", async (_, world, one, other, list) => {
    const orders = await inEveryOrder(world, one, other, async (after) => {
      expect([...((await listOf(after)) as string[])].sort()).toEqual(list);
      await agrees(after);
    });
    expect(orders).toBeGreaterThan(5);
  });

  it("leave every match as the list is, when one puts on whom the other takes off", async () => {
    const ends = new Set<string>();
    for (const world of [seed, withMina]) {
      await inEveryOrder(world, change("mina", true), change("mina", false, "admin"), async (after) => {
        ends.add(String(await listOf(after)));
        await agrees(after);
      });
    }
    // Whoever came last has their way.
    expect(ends).toEqual(new Set(["mina", ""]));
  });
});

const asked = (on: DataSource, id = "org") =>
  serverClientFor({
    ds: on,
    db: null,
    getUser: async () => ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
const made = { title: "Final", tournament_id: "cup", created_by: "org", match_admins: ["org"], status: "scheduled" };

describe("a match that comes into the tournament", () => {
  it("begins with everybody on the list", async () => {
    const at = store(withMina());
    await changeTournamentScorer(at, "cup", "noor", true, "org");
    const { data } = await asked(at).from("matches").insert([made, { ...made, title: "Third place", created_by: "noor", match_admins: ["noor"] }]).select();
    expect(data).toHaveLength(2);
    const scorers = await scorersOf(at);
    expect(data!.map((m) => scorers[m.id])).toEqual([
      ["org", "mina", "noor"],
      ["noor", "mina"],
    ]);
    // Of the tournament's name it has a copy as before.
    expect((await at.getById("matches", data![0]!.id))?.tournament_snapshot).toMatchObject({ name: "Kettle Cup" });
  });

  it("also when it was there and is moved into it, and is not over", async () => {
    const at = store(withMina());
    for (const id of ["friendly", "elsewhere", "over"]) await at.update("matches", id, { tournament_id: null });
    await asked(at).from("matches").update({ tournament_id: "cup" }).in("id", ["friendly", "elsewhere", "over"]);
    expect(await scorersOf(at)).toMatchObject({ friendly: ["org", "mina"], elsewhere: ["org", "mina"], over: ["org"] });
    // Whom a match's own scorers took out stays out, whatever else is saved.
    await at.update("matches", "friendly", { match_admins: ["org"] });
    await asked(at).from("matches").update({ venue: "Ground 2", tournament_id: "cup" }).eq("id", "friendly");
    expect(await scorersOf(at)).toMatchObject({ friendly: ["org"] });
  });

  it("does not take whoever blocked its maker since", async () => {
    const at = store({ ...withMina(), blocks: [{ id: "mina", user_id: "mina", ids: ["org"] }] });
    await changeTournamentScorer(at, "cup", "noor", true, "org");
    const { data } = await asked(at).from("matches").insert([made, { ...made, created_by: "admin", match_admins: ["admin"] }]).select();
    const scorers = await scorersOf(at);
    expect(data!.map((m) => scorers[m.id])).toEqual([
      ["org", "noor"],
      ["admin", "mina", "noor"],
    ]);
    // Of what they were given before, a block takes nothing.
    expect(scorers.next).toEqual(["org", "mina", "noor"]);
  });

  it("asks nothing more of the store where nobody is on a list", async () => {
    const [plain, listed] = [store(), store(withMina())];
    for (const at of [plain, listed]) await asked(at).from("matches").insert(made);
    expect(plain.readsByTable).toEqual({ tournaments: 1 });
    expect(plain.writesByTable).toEqual({ matches: 2 });
    expect(listed.readsByTable).toMatchObject({ tournaments: 2 });
  });

  it.each([
    ["somebody is put on the list", seed, change("mina", true)],
    ["somebody is taken off it", withMina, change("mina", false)],
  ])("has the scorers of the list when %s at that moment", async (_, world, changes) => {
    const orders = await inEveryOrder(world, changes, async (on) => asked(on).from("matches").insert(made), async (after) => {
      expect(await after.query("matches", [{ field: "title", op: "==", value: "Final" }])).toHaveLength(1);
      await agrees(after);
    });
    expect(orders).toBeGreaterThan(10);
  });
});

const NEW = "new@mail.example";
const LIST = "scorer_tournament_ids";
const invites = async (on: DataSource) => on.query("invitations", []);
const invite = (id: string, more: object = {}): Doc => ({
  id,
  email: NEW,
  invited_by: "org",
  status: "pending",
  accepted_by: null,
  [LIST]: ["cup"],
  created_at: "2026-03-01T10:00:00.000Z",
  ...more,
});
/** Somebody is invited, and not here yet. */
const withInvite = (more: object = {}) => (): Record<string, Doc[]> => ({ ...seed(), invitations: [invite("i1", more)] });

describe("somebody without an account, invited to score a tournament", () => {
  it("scores all of it from their first sign-in, with what was made meanwhile", async () => {
    expect(await inviteTournamentScorer(ds, "org", " New@Mail.example ", "cup")).toEqual({ status: "invited" });
    expect(await inviteTournamentScorer(ds, "admin", NEW, "cup")).toEqual({ status: "already_invited" });
    // Asked for one match and for another tournament too, it is one invitation.
    expect(await inviteEmail(ds, "org", NEW, "friendly")).toEqual({ status: "already_invited" });
    expect(await inviteTournamentScorer(ds, "org", NEW, "other")).toEqual({ status: "already_invited" });
    expect(await invites(ds)).toEqual([
      expect.objectContaining({ email: NEW, invited_by: "org", status: "pending", [LIST]: ["cup", "other"], scorer_match_ids: ["friendly"] }),
    ]);

    const { data } = await asked(ds).from("matches").insert(made).select().single();
    await acceptInvitations(ds, NEW, "new");
    expect(await listOf(ds)).toEqual(["new"]);
    expect(await scorersOf(ds)).toMatchObject({
      next: ["org", "new"],
      live: ["org", "new"],
      caps: ["cap", "new"],
      over: ["org"],
      elsewhere: ["org", "new"],
      friendly: ["org", "new"],
      [data!.id]: ["org", "new"],
    });
    expect(await invites(ds)).toMatchObject([{ status: "accepted", accepted_by: "new" }]);
  });

  it("is on the list at once when they have an account", async () => {
    await ds.insert("users_private", [{ id: "mina", email: "mina@mail.example" }]);
    expect(await inviteTournamentScorer(ds, "org", "mina@mail.example", "cup")).toEqual({
      status: "added_scorer",
      name: "mina Test",
      matches: ["next", "live", "caps"],
    });
    expect(await inviteTournamentScorer(ds, "org", "mina@mail.example", "cup")).toEqual({
      status: "already_scorer",
      name: "mina Test",
      matches: [],
    });
    expect(await listOf(ds)).toEqual(["mina"]);
    expect(await invites(ds)).toEqual([]);
    await ds.insert("blocks", [{ id: "mina", user_id: "mina", ids: ["admin"] }]);
    await changeTournamentScorer(ds, "cup", "mina", false, "org");
    await expect(inviteTournamentScorer(ds, "admin", "mina@mail.example", "cup")).rejects.toThrow(CANNOT_BE_ADDED);
  });

  it("is invited, seen and taken back by the organisers alone", async () => {
    ds = store({ ...withInvite()(), ...{ tournaments: withMina().tournaments! } });
    for (const by of ["mina", "member", "cap", null]) {
      await expect(inviteTournamentScorer(ds, by, "other@mail.example", "cup")).rejects.toThrow();
      await expect(invitedToMatch(ds, by, "cup", LIST)).rejects.toThrow();
      await expect(takeInviteBack(ds, by, "i1", "cup", LIST)).rejects.toThrow();
      await expect(revokeInvitation(ds, by, "i1")).rejects.toThrow();
    }
    await expect(inviteTournamentScorer(ds, "org", "not an address", "cup")).rejects.toThrow("valid email");
    expect(await invites(ds)).toEqual([invite("i1")]);
    // The club's admin did not send it.
    expect(await invitedToMatch(ds, "admin", "cup", LIST)).toEqual([
      { id: "i1", email: NEW, created_at: "2026-03-01T10:00:00.000Z" },
    ]);
    await takeInviteBack(ds, "admin", "i1", "cup", LIST);
    expect(await invitedToMatch(ds, "admin", "cup", LIST)).toEqual([]);
    expect(await invites(ds)).toMatchObject([{ status: "revoked", [LIST]: [] }]);
    await acceptInvitations(ds, NEW, "new");
    expect(await listOf(ds)).toEqual(["mina"]);
  });

  it.each([
    ["another tournament", { [LIST]: ["cup", "other"] }],
    ["a match", { scorer_match_ids: ["friendly"] }],
    ["the graphics of one", { streamer_match_ids: ["friendly"] }],
    ["a team in an auction", { auction_owner_keys: ["other|t1"], auction_ids: ["other"] }],
  ])("keeps %s when the tournament is taken back, and the other way round", async (_, more) => {
    ds = store(withInvite(more)());
    await takeInviteBack(ds, "org", "i1", "cup", LIST);
    expect(await invites(ds)).toMatchObject([{ status: "pending", ...more, [LIST]: LIST in more ? ["other"] : [] }]);

    ds = store(withInvite({ scorer_match_ids: ["friendly"] })());
    await takeInviteBack(ds, "org", "i1", "friendly", "scorer_match_ids");
    expect(await invites(ds)).toMatchObject([{ status: "pending", scorer_match_ids: [], [LIST]: ["cup"] }]);
  });

  it("can be withdrawn whole by who organises all it is to", async () => {
    ds = store(withInvite({ invited_by: "gone", [LIST]: ["cup", "other"] })());
    // The club's admin has no say over the other tournament.
    await expect(revokeInvitation(ds, "admin", "i1")).rejects.toThrow("Only the person who sent this invite");
    expect(await revokeInvitation(ds, "org", "i1")).toEqual({ status: "revoked" });
  });

  it("goes on at the next sign-in where a server stopped half way", async () => {
    ds = store(withInvite()());
    const query = ds.query.bind(ds);
    vi.spyOn(ds, "query").mockImplementation(async (table, ...asked) => {
      if (table === "matches") throw new Error("the server stopped");
      return query(table, ...asked);
    });
    await expect(acceptInvitations(ds, NEW, "new")).rejects.toThrow("stopped");
    vi.restoreAllMocks();
    expect(await listOf(ds)).toEqual(["new"]);
    expect(await scorersOf(ds)).toMatchObject({ next: ["org"] });
    await acceptInvitations(ds, NEW, "new");
    expect(await scorersOf(ds)).toMatchObject({ next: ["org", "new"], live: ["org", "new"] });
    expect(await invites(ds)).toMatchObject([{ status: "accepted", accepted_by: "new" }]);
  });
});

describe("an invitation taken up at the moment it is taken back", () => {
  const signsIn = (on: DataSource) => acceptInvitations(on, NEW, "new");

  it.each([
    ["from the tournament", (on: DataSource) => takeInviteBack(on, "org", "i1", "cup", LIST), /signed in meanwhile and can score this tournament/],
    ["altogether", (on: DataSource) => revokeInvitation(on, "org", "i1"), /already accepted/],
  ])("gives all or nothing, and says which: %s", async (_, takesBack, tooLate) => {
    const ends = new Set<string>();
    await inEveryOrder(withInvite(), signsIn, takesBack, async (after, [, said]) => {
      const [{ status }] = (await invites(after)) as [Doc];
      ends.add(String(status));
      if (said instanceof Error) expect(said.message).toMatch(tooLate);
      expect([status, await listOf(after)]).toEqual(said instanceof Error ? ["accepted", ["new"]] : ["revoked", []]);
      await agrees(after);
    });
    expect(ends).toEqual(new Set(["accepted", "revoked"]));
  });

  it("holds for a match too, and for the graphics of one", async () => {
    for (const [list, role] of [["scorer_match_ids", "match_admins"], ["streamer_match_ids", "match_streamers"]] as const) {
      await inEveryOrder(withInvite({ [LIST]: [], [list]: ["friendly"] }), signsIn, (on) => takeInviteBack(on, "org", "i1", "friendly", list), async (after, [, said]) => {
        const theirs = ((await after.getById("matches", "friendly"))![role] ?? []) as string[];
        expect(theirs.includes("new")).toBe(said instanceof Error);
      });
    }
  });

  it("is one sign-in, from two pages at once", async () => {
    // How the matches follow then is above: "one person, twice".
    const noMatches = () => ({ ...withInvite()(), matches: [] });
    await inEveryOrder(noMatches, signsIn, signsIn, async (after, said) => {
      expect(said).toEqual([undefined, undefined]);
      expect(await listOf(after)).toEqual(["new"]);
      expect(await invites(after)).toMatchObject([{ status: "accepted" }]);
    });
  });

  it("loses nothing they are invited to at that moment", async () => {
    await inEveryOrder(withInvite(), signsIn, (on) => inviteTournamentScorer(on, "org", NEW, "other"), async (after) => {
      // Whatever came too late for this sign-in waits for the next.
      await signsIn(after);
      expect((await after.getById("tournaments", "other"))?.scorer_ids).toEqual(["new"]);
      expect(await scorersOf(after)).toMatchObject({ next: ["org", "new"], elsewhere: ["org", "new"] });
    });
  });
});
