/**
 * Deleting a team that nothing needs. The proof first: a team with a part in
 * everything that can name one goes, and then every document of every
 * collection is as if it had never been there.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Doc } from "../datasource";
import { failWrites } from "../scoring/__fixtures__/failing";
import { everything, UID, wholeAccount } from "./__fixtures__/whole-account";
import { claimIdOf } from "./claim-docs";
import { deleteTeam, whyTeamStays } from "./delete-team";

const TEAM = "TX";
const AT = "2026-12-20T10:00:00.000Z";
/** Players without an account who are in it: these are nowhere else, and each of the others is. */
const GO = ["mailed", "solo"];
/** All of it. Whom a phone may still offer for the next side is named. */
const DONE = { stays: null, gone: GO };
const STAY = ["both", "guest", "recorded", "pooled", "scorer", "bidder"];

const nobody = (id: string): Doc => ({ id, full_name: `Only ${id}`, username: `only_${id}`, avatar_url: null, is_placeholder: true });

/** As it is, but for when it was last written. */
const plain = (docs: Map<string, Doc>) => new Map([...docs].map(([at, doc]) => [at, { ...doc, updated_at: undefined }]));

async function world() {
  const { raw, ds, db } = await wholeAccount();
  const add = (table: string, ...docs: Doc[]) => ds.insert(table, docs);
  await raw.update("clubs", "C1", { team_count: 1 });
  await add("users", ...STAY.map(nobody));
  await add("team_players", { id: "b_both", team_id: "TB", user_id: "both" });
  const board = (await raw.getById("live_state", "M")) as Doc & { refs: { names: object } };
  await raw.update("live_state", "M", { refs: { ...board.refs, names: { ...board.refs.names, guest: "Only guest" } } });
  await add("player_matches", { id: "OLD_recorded", match_id: "OLD", user_id: "recorded" });
  const pool = (await raw.getById("auction_pool", "a")) as Doc & { player_ids: string[] };
  await raw.update("auction_pool", "a", { player_ids: [...pool.player_ids, "pooled"] });
  await raw.update("matches", "OTHER", { match_admins: ["scorer"] });
  // Invited by email before they ever signed in: on the day they bid for a team.
  const auction = (await raw.getById("auctions", "a")) as Doc & { teams: (Doc & { owners: object[] })[]; owner_ids: string[] };
  auction.teams[1]!.owners.push({ id: "bidder", name: "Only bidder" });
  await raw.update("auctions", "a", { teams: auction.teams, owner_ids: [...auction.owner_ids, "bidder"] });
  const before = everything(raw);

  await add("users", ...GO.map(nobody));
  await add("users_private", { id: "mailed", email: "mailed@mail.example", phone: null }, { id: "solo", email: "player.solo.1@players.local", phone: null });
  await add("player_career_stats", { id: "solo", user_id: "solo", matches: 0 });
  await add("teams", { id: TEAM, name: "Made twice", created_by: "co", captain_id: "solo", vice_captain_id: "b5", club_id: "C1", logo_url: "https://files.example/1.png" });
  await raw.update("clubs", "C1", { team_count: 2 });
  await add("team_players", ...["co", "b5", ...GO, ...STAY].map((id) => ({ id: `x_${id}`, team_id: TEAM, user_id: id })));
  await add("squad_leavers", { id: `${TEAM}_b3`, team_id: TEAM, user_id: "b3", left_at: AT });
  const follows = (await raw.getById("follows", "b1")) as Doc & { targets: string[] };
  await raw.update("follows", "b1", { targets: [`team:${TEAM}`, ...follows.targets, "player:solo"] });
  await add("player_claims", { id: claimIdOf("solo", "b4"), player_id: "solo", user_id: "b4", state: "asked", said: {}, team_ids: [TEAM], asks: ["co"], waits_for: [], asked_at: AT, updated_at: AT });
  await add("player_links", { id: "lx", player_id: "solo", made_by: "co", made_at: AT, until: AT, used_by: null });
  // A place asked for and one refused hold nobody up: who asked is no more.
  await add("tournament_registrations", { id: "trx", tournament_id: "T1", team_id: TEAM, status: "rejected" }, { id: "try", tournament_id: "a", team_id: TEAM, status: "pending" });
  await add("tournament_standings", { id: "tsx", tournament_id: "T1", team_id: TEAM, points: 0 });

  const photos = new Set([`${TEAM}/logo-1.png`, `${TEAM}/logo-2.png`, `${TEAM}L/logo-1.png`]);
  const deletePhotos = vi.fn(async (id: string) => {
    for (const path of photos) if (path.startsWith(`${id}/`)) photos.delete(path);
  });
  const as = (uid: string | null) => ({ ds, db, uid, deletePhotos });
  return { raw, add, photos, deletePhotos, before, as, all: () => everything(raw) };
}
type World = Awaited<ReturnType<typeof world>>;

function isGone({ all, before, photos }: World) {
  expect(plain(all())).toEqual(plain(before));
  expect([...photos]).toEqual([`${TEAM}L/logo-1.png`]);
}

let its: World;
beforeEach(async () => {
  its = await world();
});

describe("a team that nothing needs", () => {
  it.each([["who made it", "co"], ["the club's owner", UID], ["another admin of its club", "a2"]])("goes with all that names it, by %s", async (_who, uid) => {
    expect(await whyTeamStays(its.as(uid), TEAM)).toBeNull();
    expect(await deleteTeam(its.as(uid), TEAM)).toEqual(DONE);
    isGone(its);
  });

  it("is for nobody else to delete: not for its captain, nor for who only plays in it", async () => {
    await its.raw.update("teams", TEAM, { captain_id: "b2" });
    const there = its.all();
    for (const uid of ["b2", "b5", "b1", null]) {
      await expect(whyTeamStays(its.as(uid), TEAM)).rejects.toThrow("not_authorized");
      await expect(deleteTeam(its.as(uid), TEAM)).rejects.toThrow("not_authorized");
    }
    expect(its.all()).toEqual(there);
    expect(its.deletePhotos).not.toHaveBeenCalled();
  });

  it("is gone once, from two phones at once or tapped again", async () => {
    const both = await Promise.all([deleteTeam(its.as("co"), TEAM), deleteTeam(its.as("a2"), TEAM)]);
    expect(both.map((one) => one.stays)).toEqual([null, null]);
    isGone(its);
    const done = its.all();
    expect(await whyTeamStays(its.as("co"), TEAM)).toBeNull();
    expect(await deleteTeam(its.as("co"), TEAM)).toEqual({ stays: null, gone: [] });
    expect(its.all()).toEqual(done);
  });

  it.each(["player_claims", "player_links", "follows", "users_private", "player_career_stats", "users", "team_players", "teams"])("is found again by whoever finishes it when %s did not answer", async (table) => {
    const line = failWrites(its.raw, table);
    await expect(deleteTeam(its.as("co"), TEAM)).rejects.toThrow("UNAVAILABLE");
    expect(line.failed).toBe(1);
    expect(await its.raw.getById("teams", TEAM)).not.toBeNull();
    expect((await deleteTeam(its.as("co"), TEAM)).stays).toBeNull();
    isGone(its);
  });

  it("is found again when its photos could not be deleted", async () => {
    its.deletePhotos.mockRejectedValueOnce(new Error("storage is down"));
    await expect(deleteTeam(its.as("co"), TEAM)).rejects.toThrow("storage is down");
    expect(await its.raw.getById("teams", TEAM)).not.toBeNull();
    expect(await deleteTeam(its.as("co"), TEAM)).toEqual(DONE);
    isGone(its);
  });
});

describe("a team that something needs", () => {
  const match = (id: string, status: string, side = "team1_id"): Doc => ({ id, status, team1_id: "TA", team2_id: "TB", [side]: TEAM });
  const PLAYED = "A team that has played stays.";
  const TAKE_OUT = "The organisers have to take it out first.";

  /** The reason, asked before and once more when it is told to go; nothing has changed. */
  async function stays(why: string) {
    const there = its.all();
    expect(await whyTeamStays(its.as("co"), TEAM)).toBe(why);
    expect(await deleteTeam(its.as("co"), TEAM)).toEqual({ stays: why, gone: [] });
    expect(its.all()).toEqual(there);
    expect(its.deletePhotos).not.toHaveBeenCalled();
  }

  it("has played, or is playing", async () => {
    await its.raw.insert("matches", [match("m1", "live", "team2_id")]);
    await stays(`It is in 1 match. ${PLAYED}`);
    await its.raw.insert("matches", [match("m2", "completed"), match("m3", "scheduled")]);
    await stays(`It is in 3 matches. ${PLAYED}`);
  });

  it("has a match to come", async () => {
    await its.raw.insert("matches", [match("m1", "scheduled")]);
    await stays("It is in 1 match that has not been played. That has to be deleted first.");
    await its.raw.insert("matches", [match("m2", "cancelled", "team2_id")]);
    await stays("It is in 2 matches that have not been played. Those have to be deleted first.");
  });

  it("is in a tournament, in an auction, or in both", async () => {
    await its.raw.update("tournament_registrations", "trx", { status: "confirmed" });
    await stays(`It is in Cup. ${TAKE_OUT}`);
    const auction = (await its.raw.getById("auctions", "a")) as Doc & { teams: Doc[] };
    await its.raw.update("auctions", "a", { teams: [...auction.teams, { ...auction.teams[0]!, id: TEAM, owners: [] }] });
    // Taken out of the tournament, and still in its auction.
    await its.raw.update("tournament_registrations", "try", { status: "rejected" });
    await stays(`It is in Cup and the auction of Winter Cup. ${TAKE_OUT}`);
    await its.raw.update("tournament_registrations", "trx", { status: "rejected" });
    await its.raw.update("tournament_registrations", "try", { status: "confirmed" });
    await stays(`It is in Winter Cup and its auction. ${TAKE_OUT}`);
    await its.raw.insert("matches", [match("m1", "scheduled")]);
    await stays(`It is in 1 match that has not been played. That has to be deleted first. It is in Winter Cup and its auction. ${TAKE_OUT}`);
  });

  it("stays with everybody in it when a match with it is made while it is being deleted", async () => {
    const kept = () => [`teams/${TEAM}`, "users/solo", "users/mailed", "users_private/mailed", "player_career_stats/solo"].map((at) => its.all().get(at));
    const there = kept();
    its.deletePhotos.mockImplementationOnce(() => its.raw.insert("matches", [match("m1", "scheduled")]).then(() => undefined));
    expect(await deleteTeam(its.as("co"), TEAM)).toEqual({ stays: "It is in 1 match that has not been played. That has to be deleted first.", gone: [] });
    expect(kept()).toEqual(there);
  });
});
