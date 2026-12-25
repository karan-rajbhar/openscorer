/**
 * Whoever deleted their account stays gone: a sign-in from before does not
 * bring them back, and nobody can find, add, claim or merge them.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import { addMatchScorer, getMatchScorers, searchScorers } from "~/app/matches/mutations";
import { addMatchStreamer } from "~/app/matches/streamers";
import { updateProfile, updateUsername } from "~/app/players/actions";
import { addPlayerToTeam } from "~/app/teams/actions";
import { addOwner } from "~/lib/auction/owner-invites";
import { addPoolPlayers, mergePoolPlayer } from "~/lib/auction/store";
import type { MyClaim } from "~/lib/claims/types";
import { serverClientFor } from "~/lib/firebase/server-client";
import { searchPlayers } from "~/lib/firebase/search-players";
import { callRpc } from "~/lib/firebase/rpc";
import { everything, GUEST, UID, WHO, wholeAccount } from "~/lib/firebase/rpc/__fixtures__/whole-account";
import { deleteAccount, finishDeletion } from "~/lib/firebase/rpc/delete-account";
import { ensureOwnProfile } from "~/lib/firebase/rpc/profiles";
import { FORMER_PLAYER, isHere } from "./former-player";
import { loadSharePlayer } from "./share-card-server";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T10:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

const nothing = async () => undefined;
const google = { id: UID, email: WHO.email, phone: null, user_metadata: { full_name: WHO.name, avatar_url: "https://lh3.googleusercontent.com/a/me" } };

/** They have gone; somebody else, or they on a phone that has not heard, goes on. */
async function gone() {
  const its = await wholeAccount();
  const ctx = { ds: its.ds, db: its.db, deletePhotos: nothing, deleteSignIn: nothing };
  await deleteAccount(ctx, UID);
  await finishDeletion(ctx, UID);
  const as = (user: { id: string } | null) => {
    const client = serverClientFor({
      ds: its.raw, db: its.db, getUser: async () => user && { email: null, phone: null, user_metadata: {}, ...user },
      setDisplayName: nothing, setPhotoUrl: nothing, isBlocked: async () => false, storage: { from: () => ({ upload: vi.fn(), remove: vi.fn() }) } as never,
    });
    state.client = client;
    return client;
  };
  const call = (name: string, args: Record<string, unknown>, uid: string) =>
    callRpc(name, args, { ds: its.ds, db: its.db, uid, user: null, isBlocked: async () => false });
  return { ...its, as, call, all: () => everything(its.raw) };
}

describe("somebody who deleted their account", () => {
  it("is not brought back by a sign-in from before", async () => {
    const { ds, as, all } = await gone();
    const before = all();
    await expect(ensureOwnProfile(ds, google)).rejects.toThrow("account_deleted");
    as(google);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await updateProfile({ full_name: WHO.name, location: WHO.city });
    expect((await updateUsername(WHO.handle)).success).toBe(false);
    const after = all();
    // That they tried is counted; the second look takes it away.
    after.delete(`account_usage/${UID}`);
    expect(after).toEqual(before);
  });

  it("is a new person with an empty profile when they come back with the same Google account", async () => {
    const { ds, all } = await gone();
    const before = all();
    const again = { ...google, id: "a1-again" };
    expect(await ensureOwnProfile(ds, again)).toMatchObject({ action: "created" });
    const after = all();
    expect(after.get("users/a1-again")).toMatchObject({ full_name: WHO.name });
    expect([...after.keys()].filter((at) => !before.has(at)).sort()).toEqual(["users/a1-again", "users_private/a1-again"]);
    for (const [at, doc] of before) expect([at, after.get(at)]).toEqual([at, doc]);
  });

  it("is that new person too when a server that had let them in before wrote their address again", async () => {
    const { ds, raw } = await gone();
    // Its sign-in had read their profile, and came to this only now.
    await raw.insert("users_private", [{ id: UID, email: WHO.email, phone: null }]);
    expect(await ensureOwnProfile(ds, { ...google, id: "a1-again" })).toMatchObject({ action: "created", full_name: WHO.name });
    expect(isHere(await raw.getById("users", "a1-again"))).toBe(true);
    expect(isHere(await raw.getById("users", UID))).toBe(false);
  });

  it("is found by nobody, by their name or as who has gone", async () => {
    const { as, raw } = await gone();
    const db = as({ id: "b1" });
    for (const typed of [WHO.name, "Edvin", WHO.handle, `@${WHO.handle}`, WHO.guestName, FORMER_PLAYER, "Former"]) {
      const { data } = await searchPlayers(db as never, typed);
      expect(JSON.stringify(data), typed).not.toContain(UID);
      expect((await searchScorers(typed)).data.map((u) => u.id), typed).not.toContain(UID);
    }
    expect((await searchScorers(WHO.email)).data).toEqual([]);
    // Their page, by its old addresses too, and what a link to it shows.
    for (const ref of [UID, `@${WHO.handle}`]) expect(await loadSharePlayer(ref, raw), ref).toBeNull();
  });

  it("is added nowhere: not to a squad, a match, an auction or as an owner", async () => {
    const { ds, raw, as, all, call } = await gone();
    await raw.update("auctions", "a", { status: "setup" });
    const pool = raw.all("auction_pool")[0]!.players as { id: string }[];
    await raw.update("auction_pool", "a", { players: pool.filter((p) => p.id !== UID).map((p) => (p.id === "p1" ? { ...p, added_new: true } : p)) });
    const before = all();

    // Whoever they once were leads to them, and so nowhere.
    for (const id of [UID, GUEST]) {
      as({ id: "b1" });
      expect(await addPlayerToTeam("TB", id)).toEqual({ error: "That player no longer exists" });
      await expect(call("add_team_player", { p_team_id: "TB", p_user_id: id }, "b1")).rejects.toThrow("player_not_found");
      expect(await call("add_team_players", { p_team_id: "TB", p_user_ids: [id] }, "b1")).toEqual({ added: [], refused: [{ user_id: UID, reason: "player_not_found" }] });
    }
    as({ id: "co" });
    expect((await addMatchScorer("M", UID)).success).toBe(false);
    expect(await addMatchStreamer("M", UID)).toEqual({ success: false, error: "Player not found" });

    expect(await addPoolPlayers(ds, "b1", "a", [UID])).toEqual({ added: 0, skipped: [{ id: UID, name: "A player", reason: "Their page is no longer on OpenScorer" }] });
    await expect(mergePoolPlayer(ds, "b1", "a", "p1", UID)).rejects.toThrow("no longer on OpenScorer");
    expect(await addOwner(ds, "a", "t1", UID)).toBe("missing");
    const after = all();
    // The profile of whoever asked, brought up to date.
    after.delete("users_private/b1");
    expect(after).toEqual(before);
  });

  it("is not among those who can correct a match they made", async () => {
    const { as } = await gone();
    as({ id: "b1" });
    expect((await getMatchScorers("OLD")).data).toEqual({ createdBy: null, matchAdmins: [{ id: "co", full_name: "Mina Holt", avatar_url: null, username: "mina" }], tournamentId: "T1" });
  });

  it("is nobody to merge a player into, to take over, or to ask", async () => {
    const { ds, all, call } = await gone();
    await ds.insert("team_players", [{ id: "tp_named", team_id: "TA", user_id: "named", added_by: "admin-user" }]);
    const before = all();
    await expect(call("merge_player", { p_team_id: "TA", p_from_id: "named", p_to_id: UID }, "admin-user")).rejects.toThrow("player_not_found");
    for (const id of [UID, GUEST]) await expect(call("claim_player", { p_player_id: id }, "b3"), id).rejects.toThrow();
    expect(all()).toEqual(before);
    // Somebody waited for their word: now the others who run that team are asked, and nobody waits for them.
    const [claim] = (await call("my_claims", {}, "b5")) as MyClaim[];
    expect(claim).toMatchObject({ state: "asked", waitingFor: [{ people: expect.arrayContaining(["Player A2"]) as string[] }] });
    expect(JSON.stringify(claim)).not.toContain(FORMER_PLAYER);
  });
});
