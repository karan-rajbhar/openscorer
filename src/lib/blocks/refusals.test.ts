// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `shy` and `mate` blocked `cap`, who runs a team, a club, a match and an
 * auction; `free` blocked nobody. What `cap` can no longer do to them, and
 * that a match being scored never notices any of it.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }));
vi.mock("~/lib/firebase/live-sync", () => ({ notifySquadChanged: vi.fn(), refreshLiveMatchesFor: vi.fn() }));
const { state } = vi.hoisted(() => ({ state: { ds: null as unknown, me: "cap" } }));
vi.mock("~/lib/firebase/server-ds", () => ({ serverDataSource: () => state.ds }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => ({ id: state.me, email: `${state.me}@example.com`, phone: null, user_metadata: {} }) as never,
      }),
  };
});

import { inductHallOfFame, inviteClubMember } from "~/app/clubs/actions";
import { inviteToApp } from "~/app/invitations/actions";
import { addMatchScorer } from "~/app/matches/mutations";
import { addMatchStreamer, inviteMatchStreamer } from "~/app/matches/streamers";
import {
  addExistingPlayerQuick,
  addExistingPlayersQuick,
  addPlayerToTeam,
  addSquadPlayerQueued,
  mergePlayerInto,
  previewMergePlayer,
} from "~/app/teams/actions";
import {
  addAuctionPlayers,
  addNewAuctionPlayer,
  inviteAuctionOwner,
  mergeAuctionPlayer,
  setUpAuction,
} from "~/app/tournaments/auction-actions";
import { AUCTION_POOL } from "~/lib/auction/types";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { acceptInvitations } from "~/lib/firebase/rpc/access";
import { BLOCKS, CANNOT_BE_ADDED, setBlock } from "./store";
import { BLOCK_DOES, BLOCKED_NOTE } from "./words";

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let ds: MemoryDataSource;
const squad = () =>
  ds
    .all("team_players")
    .filter((r) => r.team_id === "t1")
    .map((r) => r.user_id);
const doc = async (table: string, id: string) => (await ds.getById(table, id))!;

const person = (id: string, more: object = {}): Doc => ({ id, full_name: `Player ${id}`, username: id, is_placeholder: false, ...more });
const match = (id: string, status: string, scheduled_at: string | null): Doc => ({
  id,
  title: id,
  status,
  scheduled_at,
  team1_id: "t1",
  team2_id: "t2",
  created_by: "cap",
  match_admins: ["cap"],
});

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  state.me = "cap";
  ds = new MemoryDataSource({
    users: [
      ...["cap", "shy", "mate", "free", "other"].map((id) => person(id)),
      person("guest", { is_placeholder: true }),
    ],
    users_private: ["cap", "shy", "mate", "free"].map((id) => ({ id, email: `${id}@example.com`, phone: null })),
    teams: [
      { id: "t1", name: "Harbour XI", created_by: "cap", captain_id: "cap" },
      { id: "t2", name: "Lakeside", created_by: "other" },
    ],
    team_players: ["cap", "mate", "guest"].map((id) => ({ id: `t1-${id}`, team_id: "t1", user_id: id })),
    matches: [
      match("live", "live", inDays(-3)),
      match("today", "scheduled", inDays(0.1)),
      match("late", "scheduled", inDays(-2)),
      match("no-time", "scheduled", null),
      match("next-week", "scheduled", inDays(7)),
      match("over", "completed", inDays(-3)),
    ],
    clubs: [{ id: "c1", name: "Harbour Club", owner_id: "cap" }],
    tournaments: [{ id: "cup", name: "Harbour Cup", created_by: "cap", status: "upcoming" }],
    tournament_registrations: [{ id: "r1", tournament_id: "cup", team_id: "t1", status: "confirmed" }],
  });
  state.ds = ds;
  await setBlock(ds, "shy", "cap", true);
  await setBlock(ds, "mate", "cap", true);
});

const NO = { error: CANNOT_BE_ADDED };

describe("somebody who blocked the captain", () => {
  it("is not put in a squad, in no way there is", async () => {
    expect(await addPlayerToTeam("t1", "shy")).toEqual(NO);
    expect(await addPlayerToTeam("t1", "shy", "captain")).toEqual(NO);
    expect(await addExistingPlayerQuick("t1", "shy")).toEqual({ data: null, ...NO });
    expect(await addExistingPlayersQuick("t1", ["free", "shy", "mate"])).toMatchObject({
      data: {
        // Who is in it already stays, and is no news.
        added: [{ user_id: "free" }, { user_id: "mate" }],
        refused: [{ user_id: "shy", reason: CANNOT_BE_ADDED }],
      },
      error: null,
    });
    // Nor by giving them a player who is in it.
    expect(await previewMergePlayer("t1", "guest", "shy")).toMatchObject(NO);
    expect(await mergePlayerInto("t1", "guest", "shy")).toMatchObject(NO);
    expect(squad()).toEqual(["cap", "mate", "guest", "free"]);
    expect(await doc("teams", "t1")).toMatchObject({ captain_id: "cap" });
  });

  it("is made no scorer, streamer or owner, by name or by email", async () => {
    await setUpAuction("cup");
    expect(await addMatchScorer("today", "shy@example.com")).toMatchObject({ success: false, ...NO });
    expect(await inviteToApp("shy@example.com", "today")).toEqual(NO);
    expect(await addMatchStreamer("today", "shy")).toEqual({ success: false, ...NO });
    expect(await inviteMatchStreamer("shy@example.com", "today")).toEqual(NO);
    expect(await inviteAuctionOwner("cup", "t1", "shy@example.com")).toEqual({ data: null, ...NO });
    expect(await doc("matches", "today")).toMatchObject({ match_admins: ["cap"] });
    expect((await doc("matches", "today")).match_streamers ?? []).toEqual([]);
    expect(JSON.stringify(await doc("auctions", "cup"))).not.toContain("shy");
    // The same for somebody who did not block them.
    expect(await addMatchScorer("today", "free@example.com")).toMatchObject({ success: true });
    expect(await inviteAuctionOwner("cup", "t1", "free@example.com")).toMatchObject({ data: { status: "added_owner" } });
  });

  it("is put in no auction, with why it seems", async () => {
    await setUpAuction("cup");
    expect(await addAuctionPlayers("cup", ["free", "shy"])).toMatchObject({
      data: { added: 1, skipped: [{ id: "shy", reason: CANNOT_BE_ADDED }] },
    });
    await addNewAuctionPlayer("cup", "Somebody New", "3f1c1d0e-7a55-4c37-9d0f-0d8f0b3f0a11");
    const made = ((await doc(AUCTION_POOL, "cup")).players as { id: string; name: string }[]).find((p) => p.name === "Somebody New")!;
    expect(await mergeAuctionPlayer("cup", made.id, "shy")).toEqual({ data: null, ...NO });
    expect((await doc(AUCTION_POOL, "cup")).player_ids).not.toContain("shy");
  });

  it("is made a member of no club, and stands in no hall of fame", async () => {
    expect(await inviteClubMember("c1", "shy@example.com")).toEqual(NO);
    const honour = { playerId: "shy", category: "legend", title: "Best of all" };
    expect(await inductHallOfFame("c1", honour)).toEqual(NO);
    expect([...ds.all("club_memberships"), ...ds.all("club_hall_of_fame")]).toEqual([]);
    expect(await inviteClubMember("c1", "free@example.com")).toMatchObject({ status: "added" });
    expect(await inductHallOfFame("c1", { ...honour, playerId: "free" })).toEqual({ success: true });
  });

  it("can be added again once they have unblocked them", async () => {
    await setBlock(ds, "shy", "cap", false);
    expect(await addPlayerToTeam("t1", "shy")).toEqual({ success: true });
  });

  it("still adds themselves, and comes in by an invite of before", async () => {
    // Blocking only goes one way: whoever blocked can add the other.
    state.me = "shy";
    await ds.update("teams", "t2", { created_by: "shy" });
    expect(await addPlayerToTeam("t2", "shy")).toEqual({ success: true });
    expect(await addPlayerToTeam("t2", "cap")).toEqual({ success: true });
    await ds.insert("invitations", [{ id: "i1", email: "shy@example.com", status: "pending", invited_by: "cap", scorer_match_ids: ["today"] }]);
    await acceptInvitations(ds, "shy@example.com", "shy");
    expect((await doc("matches", "today")).match_admins).toEqual(["cap", "shy"]);
  });
});

describe("a player without an account who turns out to be somebody", () => {
  it("stays blocked as who they are, and can be so in a squad they are in", async () => {
    await setBlock(ds, "free", "guest", true);
    expect(await mergePlayerInto("t1", "guest", "mate")).toMatchObject({ error: null });
    expect(await doc(BLOCKS, "free")).toMatchObject({ ids: ["mate"] });
  });
});

describe("a match that is being scored", () => {
  const queued = (matchId: string, userId: string) =>
    addSquadPlayerQueued(matchId, { teamId: "t1", userId, name: "x", isNew: false }, "3f1c1d0e-7a55-4c37-9d0f-0d8f0b3f0a22");

  it.each(["live", "today", "late", "no-time", "over"])("takes them from the scoring screen (%s)", async (id) => {
    expect(await addExistingPlayerQuick("t1", "shy", id)).toMatchObject({ data: { user_id: "shy" }, error: null });
    expect(squad()).toContain("shy");
  });

  it("is named where somebody blocks, and beside whom they blocked", () => {
    expect(BLOCK_DOES.join(" ")).toContain("whoever scores a match can still put you in it");
    expect(BLOCKED_NOTE).toContain("but a match they score");
  });

  it("is never held up in the queue, whatever day it was for, and pays no read for it", async () => {
    expect(await queued("next-week", "shy")).toEqual({ error: null });
    expect(await queued("live", "mate")).toEqual({ error: null });
    expect(squad()).toEqual(["cap", "mate", "guest", "shy"]);
    expect(ds.readsByTable[BLOCKS]).toBe(2); // Both from setting them up above.
  });

  it("is no way round for a fixture of another day, or a match of somebody else's", async () => {
    expect(await addExistingPlayerQuick("t1", "shy", "next-week")).toEqual({ data: null, ...NO });
    expect(await addExistingPlayersQuick("t1", ["shy"], "next-week")).toMatchObject({ data: { added: [], refused: [{ user_id: "shy" }] } });
    await ds.update("matches", "live", { team1_id: "t2", team2_id: "t3" });
    expect(await addExistingPlayerQuick("t1", "shy", "live")).toEqual({ data: null, ...NO });
    await ds.update("matches", "today", { created_by: "other", match_admins: [] });
    expect(await addExistingPlayerQuick("t1", "shy", "today")).toEqual({ data: null, ...NO });
    expect(squad()).toEqual(["cap", "mate", "guest"]);
  });
});

describe("what it costs when nobody blocked anybody", () => {
  it("is one read for each time somebody with an account is added, and none for the others", async () => {
    ds.readsByTable = {};
    await addExistingPlayersQuick("t1", ["free", "other", "guest"]);
    expect(ds.readsByTable[BLOCKS]).toBeLessThanOrEqual(2);
    ds.readsByTable = {};
    await addExistingPlayersQuick("t1", ["guest"]);
    await addExistingPlayerQuick("t1", "guest");
    expect(ds.readsByTable[BLOCKS]).toBeUndefined();
  });
});
