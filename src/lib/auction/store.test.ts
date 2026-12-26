// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { setBlock } from "~/lib/blocks/store";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { acceptInvitations, revokeInvitation } from "~/lib/firebase/rpc/access";
import { mergePlayer } from "~/lib/firebase/rpc/merge-player";
import { addTeamPlayer } from "~/lib/firebase/rpc/profiles";
import { teamsWithSay } from "~/lib/firebase/rpc/whose-player";
import { serializableFirestore } from "~/test/serializable-firestore";
import { lotId } from "./engine";
import { auctionOf, liveOf, poolOf, resultsOf } from "./parse";
import { remapAuctionUser } from "./remap";
import {
  addPoolPlayers,
  approveRegistration,
  cancelOwnerInvite,
  createAuction,
  createPoolPlayer,
  createPoolPlayers,
  deleteAuction,
  discardAuction,
  inviteOwner,
  listRegistrations,
  mergePoolPlayer,
  pendingOwners,
  placePlayer,
  poolCandidates,
  recordTrade,
  refreshPoolFigures,
  rejectRegistration,
  removeOwner,
  removePoolPlayer,
  resetAuction,
  runCommand,
  saveRules,
  setPlayersCategory,
  setRegistrationOpen,
  setTeams,
  submitRegistration,
  syncSquads,
  unplacePlayer,
  updatePoolPlayer,
} from "./store";
import {
  AUCTION_LIVE,
  AUCTION_LOTS,
  AUCTION_POOL,
  AUCTION_REGISTRATIONS,
  AUCTION_RESULTS,
  AUCTIONS,
  AuctionError,
  AuctionRefusal,
  type Actor,
  type AuctionAction,
  type AuctionRules,
} from "./types";

const T = "tournament-1";
const ORG = "org";
const ORGANISER: Actor = { uid: ORG, organiser: true };
const NOW = "2026-12-16T10:00:00.000Z";

function user(id: string, over: Record<string, unknown> = {}): Doc {
  return {
    id,
    full_name: `Player ${id}`,
    username: id,
    avatar_url: null,
    is_placeholder: true,
    is_active: true,
    ...over,
  };
}

function squadRow(teamId: string, userId: string): Doc {
  return {
    id: `${teamId}_${userId}`,
    team_id: teamId,
    user_id: userId,
    role_in_team: "player",
  };
}

function teamDoc(id: string, name: string, players: string[]): Doc {
  return {
    id,
    name,
    short_name: id.toUpperCase(),
    logo_url: null,
    primary_color: "#112233",
    club_id: null,
    captain_id: null,
    vice_captain_id: null,
    created_by: ORG,
    roster: players.map((p) => ({
      ...squadRow(id, p),
      user: { id: p, full_name: `Player ${p}`, avatar_url: null, username: p },
    })),
  };
}

function seed(): MemoryDataSource {
  return new MemoryDataSource({
    users: [
      user(ORG, { full_name: "Organiser", is_placeholder: false }),
      user("owner-a", { full_name: "Asha Owner", is_placeholder: false }),
      user("stranger", { full_name: "Someone", is_placeholder: false }),
      ...["p1", "p2", "p3", "p4", "p5", "p6"].map((p) => user(p)),
      user("outsider"),
      user("member", { full_name: "Signed In", is_placeholder: false }),
    ],
    users_private: [
      { id: "owner-a", email: "asha@example.org" },
      { id: ORG, email: "org@example.org" },
    ],
    tournaments: [
      { id: T, name: "Summer League", created_by: ORG, club_id: null },
    ],
    teams: [
      teamDoc("ta", "Lions", ["p1", "p2", "p3"]),
      teamDoc("tb", "Tigers", ["p4", "p5", "p6"]),
      teamDoc("tc", "Bears", []),
      // Somebody else's team, with a player only it has.
      { ...teamDoc("tx", "Elsewhere", ["outsider"]), created_by: "stranger" },
    ],
    team_players: [
      ...["p1", "p2", "p3"].map((p) => squadRow("ta", p)),
      ...["p4", "p5", "p6"].map((p) => squadRow("tb", p)),
      squadRow("tx", "outsider"),
    ],
    tournament_registrations: [
      { id: "r1", tournament_id: T, team_id: "ta", status: "confirmed" },
      { id: "r2", tournament_id: T, team_id: "tb", status: "confirmed" },
      { id: "r3", tournament_id: T, team_id: "tc", status: "pending" },
    ],
    player_career_stats: [
      {
        id: "p1",
        total_matches: 12,
        total_runs: 340,
        total_wickets: 9,
        strike_rate: 131.2,
        economy_rate: 7.4,
      },
      {
        id: "p2",
        total_matches: 20,
        total_innings_batted: 18,
        total_runs: 612,
        not_outs: 3,
        highest_score: 88,
        total_fours: 61,
        total_sixes: 22,
        half_centuries: 4,
        centuries: 0,
        total_innings_bowled: 15,
        total_overs_bowled: 41.2,
        total_wickets: 17,
        best_bowling_figures: "4/21",
        five_wicket_hauls: 0,
        total_catches: 9,
        total_stumpings: 1,
        total_run_outs: 2,
        batting_average: 40.8,
        strike_rate: 128.57,
        bowling_average: 18.24,
        economy_rate: 7.5,
        acc: { hs: { r: 88, no: true } },
      },
    ],
  });
}

const RULES: Partial<AuctionRules> = {
  purse: 10_000,
  base_price: 200,
  increments: [{ from: 0, step: 100 }],
  min_squad: 2,
  max_squad: 4,
};

let ds: MemoryDataSource;
let n = 0;

/** Sends a command the way a screen does: against the state it shows. */
async function send(action: AuctionAction, actor: Actor = ORGANISER) {
  const live = liveOf(await ds.getById(AUCTION_LIVE, T));
  n += 1;
  return runCommand(
    ds,
    actor,
    T,
    { ...action, id: `cmd-${n}`, rev: live?.rev ?? 0 },
    { now: NOW, random: () => 0 },
  );
}

async function ready(rules: Partial<AuctionRules> = {}) {
  const auction = await createAuction(ds, ORG, T);
  await saveRules(ds, ORG, T, { ...auction.rules, ...RULES, ...rules });
  await addPoolPlayers(ds, ORG, T, ["p1", "p2", "p3", "p4", "p5", "p6"]);
}

const REQUEST = "11111111-aaaa-4bbb-8ccc-222222222222";
/** A player made in the auction, by name. */
async function newOne(name = "Rahul S"): Promise<string> {
  await createPoolPlayer(ds, ORG, T, name, REQUEST);
  const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
  return pool.players.find((p) => p.name === name)!.id;
}

async function results() {
  return resultsOf(await ds.getById(AUCTION_RESULTS, T))!;
}

async function live() {
  return liveOf(await ds.getById(AUCTION_LIVE, T))!;
}

beforeEach(() => {
  ds = seed();
  n = 0;
});

describe("setting an auction up", () => {
  it("is for the tournament's organisers", async () => {
    await expect(createAuction(ds, "stranger", T)).rejects.toThrow(
      /organisers/,
    );
    await expect(createAuction(ds, null, T)).rejects.toThrow(AuctionError);
  });

  it("starts from the confirmed teams, once", async () => {
    const auction = await createAuction(ds, ORG, T);
    expect(auction).toMatchObject({
      id: T,
      status: "setup",
      name: "Summer League",
    });
    expect(auction.teams.map((t) => [t.id, t.name, t.primary_color])).toEqual([
      ["ta", "Lions", "#112233"],
      ["tb", "Tigers", "#112233"],
    ]);
    await saveRules(ds, ORG, T, { ...auction.rules, purse: 50_000 });
    // Opening the tab again keeps what was set.
    expect((await createAuction(ds, ORG, T)).rules.purse).toBe(50_000);
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toEqual([]);
  });

  it("checks the rules it is given", async () => {
    const auction = await createAuction(ds, ORG, T);
    await expect(
      saveRules(ds, ORG, T, { ...auction.rules, purse: 5 }),
    ).rejects.toThrow(/purse/i);
    await expect(saveRules(ds, "stranger", T, auction.rules)).rejects.toThrow(
      /organisers/,
    );
  });

  it("takes only confirmed teams, and keeps their owners", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "asha@example.org");
    await expect(setTeams(ds, ORG, T, ["ta", "tc"])).rejects.toThrow(
      /confirmed/,
    );
    await ds.update("tournament_registrations", "r3", { status: "confirmed" });
    const auction = await setTeams(ds, ORG, T, ["ta", "tc"]);
    expect(auction.teams.map((t) => t.id)).toEqual(["tc", "ta"]);
    expect(auction.teams[1]!.owners).toEqual([
      { id: "owner-a", name: "Asha Owner" },
    ]);
  });
});

describe("the pool", () => {
  it("takes existing players with their figures", async () => {
    await createAuction(ds, ORG, T);
    const result = await addPoolPlayers(ds, ORG, T, ["p1", "member", "p1"]);
    expect(result).toEqual({ added: 2, skipped: [] });
    const stored = await ds.getById(AUCTION_POOL, T);
    expect(stored!.player_ids).toEqual(["p1", "member"]);
    const pool = poolOf(stored)!;
    expect(pool.players[0]).toMatchObject({
      id: "p1",
      name: "Player p1",
      stats: {
        matches: 12,
        runs: 340,
        wickets: 9,
        strike_rate: 131.2,
        economy: 7.4,
      },
    });
    expect(pool.players[1]!.stats).toBeNull();
    // Adding the same people again changes nothing.
    expect((await addPoolPlayers(ds, ORG, T, ["p1"])).added).toBe(0);
  });

  it("takes another team's player without an account, who goes to their buyer as a guest", async () => {
    await ready();
    expect(await addPoolPlayers(ds, ORG, T, ["outsider"])).toEqual({ added: 1, skipped: [] });
    await send({ type: "start" });
    for (const player of ["outsider", "p1"]) {
      await send({ type: "next", player_id: player });
      await send({ type: "bid", team_id: "ta", amount: 200 });
      await send({ type: "sell" });
    }
    await syncSquads(ds, ORG, T);
    const squad = ds.all("team_players").filter((r) => r.team_id === "ta");
    expect(squad.find((r) => r.user_id === "outsider")).toMatchObject({ guest: true });
    expect(squad.find((r) => r.user_id === "p1")).not.toHaveProperty("guest");
  });

  it("gives a player it made to their buyer, whoever copies the squads", async () => {
    await ds.update("teams", "tb", { created_by: "member" });
    await ready();
    const made = await newOne();
    await send({ type: "start" });
    await send({ type: "next", player_id: made });
    await send({ type: "bid", team_id: "tb", amount: 200 });
    await send({ type: "sell" });
    await syncSquads(ds, "member", T);
    const theirs = ds.all("team_players").find((r) => r.user_id === made);
    expect(theirs).toMatchObject({ team_id: "tb", added_by: "member" });
    expect(theirs).not.toHaveProperty("guest");
  });

  it("gives a player it made to who has them now, if another team had them first", async () => {
    await ds.update("teams", "tb", { created_by: "member" });
    await ready();
    const made = await newOne();
    await placePlayer(ds, ORG, T, made, "ta", 0);
    await send({ type: "start" });
    await syncSquads(ds, ORG, T);
    await recordTrade(ds, ORG, T, {
      a: { team_id: "ta", player_ids: [made] },
      b: { team_id: "tb", player_ids: [] },
    });
    // The one team's manager copies before the other team has let them go.
    await syncSquads(ds, "member", T);
    await syncSquads(ds, ORG, T);
    const rows = ds.all("team_players").filter((r) => r.user_id === made);
    expect(rows).toEqual([expect.objectContaining({ team_id: "tb" })]);
    expect(rows[0]).not.toHaveProperty("guest");
  });

  describe("whose they are", () => {
    const say = async (player: string) => (await teamsWithSay(ds, player)).map((team) => team.id);
    const sell = async (player: string, team_id: string) => {
      await send({ type: "next", player_id: player });
      await send({ type: "bid", team_id, amount: 200 });
      await send({ type: "sell" });
    };

    it("says a player it made is its organisers', then the team's that buys them, and no other's once that is taken back", async () => {
      await ds.update("teams", "tb", { created_by: "member" });
      await ready();
      const made = await newOne();
      expect(await ds.getById("users", made)).toMatchObject({ home_ids: [T] });
      expect(await say(made)).toEqual([T]);
      await send({ type: "start" });
      await sell(made, "tb");
      // Its manager copies the squad at once, and then it is put right.
      await syncSquads(ds, "member", T);
      expect(await say(made)).toEqual(["tb"]);
      await send({ type: "release", player_id: made });
      expect(await say(made)).toEqual([T]);
      await send({ type: "assign", player_id: made, team_id: "ta", price: 200 });
      await syncSquads(ds, ORG, T);
      expect(ds.all("team_players").filter((r) => r.user_id === made).map((r) => r.team_id).sort()).toEqual(["ta", "tb"]);
      expect(await say(made)).toEqual(["ta"]);
    });

    it("does not make another team's player its own by one it made who turned out to be them", async () => {
      // One account organises it and runs both of its teams.
      await ready();
      const made = await newOne();
      await placePlayer(ds, ORG, T, made, "ta", 0);
      await send({ type: "start" });
      await syncSquads(ds, ORG, T);
      const { done } = await mergePlayer({ ds, db: null, uid: ORG }, { teamId: "ta", from: made, to: "outsider" });
      expect(done).toBe(true);
      expect(await say("outsider")).toEqual(["tx"]);
      const card = poolOf(await ds.getById(AUCTION_POOL, T))!.players.find((p) => p.id === "outsider");
      expect(card).toBeDefined();
      // Nor may it put them together with anybody by itself, as those it made.
      expect(card).not.toHaveProperty("added_new");
      await send({ type: "release", player_id: "outsider" });
      await send({ type: "assign", player_id: "outsider", team_id: "tb", price: 0 });
      await syncSquads(ds, ORG, T);
      expect(ds.all("team_players").find((r) => r.team_id === "tb" && r.user_id === "outsider")).toMatchObject({ guest: true });
      expect(await say("outsider")).toEqual(["tx"]);
    });

    it("leaves whom it made with who has bought them, once it is deleted", async () => {
      await ready();
      const made = await newOne();
      await createPoolPlayers(ds, ORG, T, ["Left Over", "Not Sold"], async () => null);
      const [left, unsold] = poolOf(await ds.getById(AUCTION_POOL, T))!.players.slice(-2).map((p) => p.id);
      await placePlayer(ds, ORG, T, made, "ta", 0);
      // Somebody else had picked them before that.
      for (const id of [made, unsold!]) await addTeamPlayer(ds, "stranger", "tx", id);
      await addTeamPlayer(ds, ORG, "tb", unsold!);
      await send({ type: "start" });
      await syncSquads(ds, ORG, T);
      await deleteAuction(ds, T);
      await ds.delete("tournaments", T);
      expect(await ds.getById("users", made)).toMatchObject({ home_ids: ["ta"] });
      expect(await say(made)).toEqual(["ta"]);
      expect(await say(left!)).toEqual([]);
      // And whom nobody bought, with the one of its teams that has them.
      expect(await say(unsold!)).toEqual(["tb"]);
    });

    it.each(["finished", "still going on"])("or had them, and let them go (%s)", async (how) => {
      await ready();
      const made = await newOne();
      await send({ type: "start" });
      await addTeamPlayer(ds, ORG, "ta", made);
      await addTeamPlayer(ds, "stranger", "tx", made);
      if (how === "finished") await send({ type: "finish" });
      await ds.insert("squad_leavers", [{ id: `ta_${made}`, team_id: "ta", user_id: made }]);
      await ds.delete("team_players", ds.all("team_players").find((r) => r.team_id === "ta" && r.user_id === made)!.id);
      await deleteAuction(ds, T);
      await ds.delete("tournaments", T);
      expect(await say(made)).toEqual(["ta"]);
    });

    it("leaves them with the team it had placed them in, taken off its tournament before it began", async () => {
      await ready();
      const made = await newOne();
      await createPoolPlayers(ds, ORG, T, ["Only Typed", "Taken Along"], async () => null);
      const [typed, along] = poolOf(await ds.getById(AUCTION_POOL, T))!.players.slice(-2).map((p) => p.id);
      await placePlayer(ds, ORG, T, made, "ta", 0);
      await syncSquads(ds, ORG, T);
      await addTeamPlayer(ds, "stranger", "tx", along!);
      await discardAuction(ds, ORG, T);
      expect(await say(made)).toEqual(["ta"]);
      // Its tournament goes on, and so do its organisers.
      expect(await say(typed!)).toEqual([T]);
      expect(await say(along!)).toEqual([T]);
    });

    it("lets whoever buys them in the next auction have whom the last one left over", async () => {
      await ds.insert("tournaments", [{ id: "last", name: "Last Cup", created_by: "stranger", club_id: null }]);
      await ds.insert("users", [{ ...user("alone"), is_placeholder: true, home_ids: ["last"] }]);
      await ds.insert("auctions", [{ id: "last", status: "finished", teams: [{ id: "tx", name: "Other" }] }]);
      await ready();
      await addPoolPlayers(ds, ORG, T, ["alone"]);
      await placePlayer(ds, ORG, T, "alone", "ta", 0);
      await syncSquads(ds, ORG, T);
      expect(ds.all("team_players").find((r) => r.team_id === "ta" && r.user_id === "alone")).not.toHaveProperty("guest");
      expect(await say("alone")).toEqual(["ta"]);
    });

    it("has whom nobody has go with the team that has them after a trade", async () => {
      await ds.update("teams", "tb", { created_by: "member" });
      await ds.insert("users", [user("alone")]);
      await ready();
      await addPoolPlayers(ds, ORG, T, ["alone"]);
      await placePlayer(ds, ORG, T, "alone", "ta", 0);
      await send({ type: "start" });
      await syncSquads(ds, ORG, T);
      expect(await say("alone")).toEqual(["ta"]);
      await recordTrade(ds, ORG, T, { a: { team_id: "ta", player_ids: ["alone"] }, b: { team_id: "tb", player_ids: [] } });
      await syncSquads(ds, "member", T);
      expect(ds.all("team_players").find((r) => r.team_id === "tb" && r.user_id === "alone")).not.toHaveProperty("guest");
      expect(await say("alone")).toEqual(["tb"]);
    });
  });

  it("leaves out a player of a team led by somebody who has blocked the organiser", async () => {
    await ready();
    const made = await newOne();
    await setBlock(ds, "stranger", ORG, true);
    const { added, skipped } = await addPoolPlayers(ds, ORG, T, ["outsider", "p2"]);
    expect(added).toBe(0);
    expect(skipped).toEqual([
      { id: "outsider", name: "Player outsider", reason: "This player cannot be added." },
    ]);
    await expect(mergePoolPlayer(ds, ORG, T, made, "outsider")).rejects.toThrow(
      "This player cannot be added.",
    );
    expect(await ds.getById("users", made)).not.toBeNull();
  });

  it("refuses nobody who is in it already, whoever put them there", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const { id } = await submitRegistration(ds, T, { name: "Player outsider" });
    await addPoolPlayers(ds, ORG, T, ["outsider"]);
    // Who leads their team blocks the organiser only now.
    await setBlock(ds, "stranger", ORG, true);
    await approveRegistration(ds, ORG, T, id, { player_id: "outsider" });
    expect(await listRegistrations(ds, ORG, T)).toMatchObject([
      { status: "approved", player_id: "outsider" },
    ]);
  });

  it("says so when somebody's page is gone since they were found", async () => {
    await createAuction(ds, ORG, T);
    expect(await addPoolPlayers(ds, ORG, T, ["gone", "p1"])).toEqual({
      added: 1,
      skipped: [
        {
          id: "gone",
          name: "A player",
          reason: "Their page is no longer on OpenScorer",
        },
      ],
    });
  });

  it("sets a player's category and base price", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
      ],
    });
    await updatePoolPlayer(ds, ORG, T, "p1", {
      category_id: "m",
      base_price: 1_200,
    });
    await expect(
      updatePoolPlayer(ds, ORG, T, "p1", { category_id: "nope" }),
    ).rejects.toThrow(/category/);
    let pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players[0]).toMatchObject({
      category_id: "m",
      base_price: 1_200,
    });
    // A category taken out of the rules leaves its players in none.
    const auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    await saveRules(ds, ORG, T, { ...auction.rules, categories: [] });
    pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players[0]!.category_id).toBeNull();
  });

  it("takes no base price that no team can pay", async () => {
    await ready();
    const own = (base_price: number) =>
      updatePoolPlayer(ds, ORG, T, "p1", { base_price });
    await expect(own(10_001)).rejects.toThrow(/^Nobody could bid: a team has/);
    await own(9_000);
    // Nor a purse that is less than somebody starts at.
    await expect(saveRules(ds, ORG, T, { purse: 8_000 })).rejects.toThrow(
      /^Nobody could bid for Player p1: they start at 9,000/,
    );
    // Whom a team has already is bid for by nobody.
    await placePlayer(ds, ORG, T, "p1", "ta", 0);
    await saveRules(ds, ORG, T, { purse: 8_000 });
    // From before it was asked: everything else about them still changes.
    await unplacePlayer(ds, ORG, T, "p1");
    await saveRules(ds, ORG, T, { purse: 7_000 });
    await updatePoolPlayer(ds, ORG, T, "p1", {
      category_id: null,
      base_price: 9_000,
    });
  });

  it("leaves the category of a player in a team or on the block", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
      ],
    });
    const change = (player: string, to: object) =>
      updatePoolPlayer(ds, ORG, T, player, to);
    await placePlayer(ds, ORG, T, "p1", "ta", 300);
    // The Lions' one Marquee would not have been counted.
    await expect(change("p1", { category_id: "m" })).rejects.toThrow(
      "Player p1 is already in a team, so their category stays",
    );
    // The dialog sends both: a price of their own is no change of category.
    await change("p1", { category_id: null, base_price: 400 });
    await send({ type: "start" });
    await send({ type: "next", player_id: "p2" });
    await expect(change("p2", { category_id: "m" })).rejects.toThrow(
      "Player p2 is on the block, so their category stays",
    );
    await send({ type: "unsold" });
    await change("p2", { category_id: "m" });
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(
      pool.players.slice(0, 2).map((p) => [p.category_id, p.base_price]),
    ).toEqual([
      [null, 400],
      ["m", null],
    ]);
  });

  it("offers a team's squad in one go, without those already in", async () => {
    await createAuction(ds, ORG, T);
    await addPoolPlayers(ds, ORG, T, ["p1"]);
    expect(
      await poolCandidates(ds, ORG, T, { kind: "team", team_id: "ta" }),
    ).toEqual([
      { id: "p2", name: "Player p2" },
      { id: "p3", name: "Player p3" },
    ]);
    await expect(
      poolCandidates(ds, ORG, T, { kind: "team", team_id: "tx" }),
    ).rejects.toThrow(AuctionError);
  });

  it("keeps a player the auction has placed", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 500);
    // A captain placed before the start has not come up.
    await expect(removePoolPlayer(ds, ORG, T, "p1")).rejects.toThrow(
      "Player p1 is in a team already. Take them out of it first",
    );
    await removePoolPlayer(ds, ORG, T, "p2");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.id)).not.toContain("p2");
    await send({ type: "start" });
    await send({ type: "next", player_id: "p3" });
    await expect(removePoolPlayer(ds, ORG, T, "p3")).rejects.toThrow(
      /has come up/,
    );
    await send({ type: "unsold" });
    await expect(removePoolPlayer(ds, ORG, T, "p3")).rejects.toThrow(
      /has come up/,
    );
  });
});

describe("placing players before the start", () => {
  it("counts them in their team's purse from the first lot", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 500);
    await expect(placePlayer(ds, ORG, T, "p1", "tb", 0)).rejects.toThrow(
      /already in a team/,
    );
    // The Tigers have nobody yet: one more place to fill at 200.
    await expect(placePlayer(ds, ORG, T, "p2", "tb", 9_900)).rejects.toThrow(
      /keep enough/,
    );
    await send({ type: "start" });
    expect((await live()).teams).toEqual([
      { id: "ta", spent: 500, count: 1, cats: {} },
      { id: "tb", spent: 0, count: 0, cats: {} },
    ]);
    await expect(placePlayer(ds, ORG, T, "p2", "ta", 0)).rejects.toThrow(
      /started/,
    );
  });

  it("can be taken back", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 500);
    await unplacePlayer(ds, ORG, T, "p1");
    expect((await results()).sales).toEqual([]);
  });
});

describe("running the auction", () => {
  it("writes the lot, the results and the live document together", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "bid", team_id: "tb", amount: 300 });
    await send({ type: "sell" });

    expect(auctionOf(await ds.getById(AUCTIONS, T))!.status).toBe("live");
    expect((await results()).sales).toEqual([
      expect.objectContaining({ player_id: "p1", team_id: "tb", price: 300 }),
    ]);
    const lot = await ds.getById(AUCTION_LOTS, lotId(T, 1));
    expect(lot).toMatchObject({
      auction_id: T,
      player_id: "p1",
      outcome: { type: "sold", team_id: "tb", price: 300 },
    });
    expect((await live()).teams.find((t) => t.id === "tb")).toMatchObject({
      spent: 300,
      count: 1,
    });
    // The owners' index survives the engine's write of the auction.
    expect((await ds.getById(AUCTIONS, T))!.owner_ids).toEqual([]);
  });

  it("applies a command sent twice once", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    const rev = (await live()).rev;
    const tap = {
      type: "bid",
      team_id: "ta",
      amount: 200,
      id: "tap",
      rev,
    } as const;
    const first = await runCommand(ds, ORGANISER, T, tap, { now: NOW });
    const again = await runCommand(ds, ORGANISER, T, tap, { now: NOW });
    expect([first.status, again.status]).toEqual(["applied", "duplicate"]);
    expect((await ds.getById(AUCTION_LOTS, lotId(T, 1)))!.bids).toHaveLength(1);
    expect((await live()).lot!.bids).toBe(1);
  });

  it("lets one of two bids entered at the same moment win", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    const rev = (await live()).rev;
    await runCommand(
      ds,
      ORGANISER,
      T,
      { type: "bid", team_id: "ta", amount: 200, id: "phone-1", rev },
      { now: NOW },
    );
    await expect(
      runCommand(
        ds,
        ORGANISER,
        T,
        { type: "bid", team_id: "tb", amount: 200, id: "phone-2", rev },
        { now: NOW },
      ),
    ).rejects.toMatchObject({ code: "stale" });
    expect((await live()).lot).toMatchObject({ team_id: "ta", amount: 200 });
    // Nothing of the refused bid was written.
    expect((await ds.getById(AUCTION_LOTS, lotId(T, 1)))!.bids).toHaveLength(1);
  });

  it("refuses commands before there is an auction", async () => {
    await expect(send({ type: "start" })).rejects.toBeInstanceOf(
      AuctionRefusal,
    );
  });
});

describe("owners", () => {
  it("names someone on OpenScorer by email at once", async () => {
    await ready({ owner_bidding: true });
    expect(await inviteOwner(ds, ORG, T, "ta", " Asha@Example.org ")).toEqual({
      status: "added_owner",
      name: "Asha Owner",
    });
    expect(
      (await inviteOwner(ds, ORG, T, "ta", "asha@example.org")).status,
    ).toBe("already_owner");
    expect((await ds.getById(AUCTIONS, T))!.owner_ids).toEqual(["owner-a"]);

    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    const owner: Actor = { uid: "owner-a", organiser: false };
    await send({ type: "bid", team_id: "ta", amount: 200 }, owner);
    await expect(
      send({ type: "bid", team_id: "tb", amount: 300 }, owner),
    ).rejects.toMatchObject({ code: "not_your_team" });
    await expect(send({ type: "sell" }, owner)).rejects.toMatchObject({
      code: "not_allowed",
    });
  });

  it("invites someone new, who becomes an owner at first sign-in", async () => {
    await ready();
    expect(
      (await inviteOwner(ds, ORG, T, "tb", "new@example.org")).status,
    ).toBe("invited");
    expect(
      (await inviteOwner(ds, ORG, T, "tb", "new@example.org")).status,
    ).toBe("already_invited");
    expect(await pendingOwners(ds, ORG, T)).toEqual([
      expect.objectContaining({ team_id: "tb", email: "new@example.org" }),
    ]);

    await ds.insert("users", [
      user("new-uid", { full_name: "New Owner", is_placeholder: false }),
    ]);
    await acceptInvitations(ds, "new@example.org", "new-uid");
    const auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    expect(auction.teams.find((t) => t.id === "tb")!.owners).toEqual([
      { id: "new-uid", name: "New Owner" },
    ]);
    expect(await pendingOwners(ds, ORG, T)).toEqual([]);
  });

  it("puts nothing more into an invite they are signing in to: it is read already", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "new@example.org");
    const [invite] = ds.all("invitations");
    await ds.update("invitations", invite!.id, { accepted_by: "new-uid" });
    await inviteOwner(ds, ORG, T, "tb", "new@example.org");
    expect(ds.all("invitations").map((i) => i.auction_owner_keys)).toEqual([[`${T}|ta`], [`${T}|tb`]]);
  });

  it("can take an owner or a pending invite off a team", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "asha@example.org");
    await removeOwner(ds, ORG, T, "ta", "owner-a");
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.teams[0]!.owners).toEqual(
      [],
    );
    await inviteOwner(ds, ORG, T, "tb", "new@example.org");
    const [pending] = await pendingOwners(ds, ORG, T);
    await cancelOwnerInvite(ds, ORG, T, pending!.invite_id, "tb");
    expect(await pendingOwners(ds, ORG, T)).toEqual([]);
    await expect(
      inviteOwner(ds, "stranger", T, "ta", "x@example.org"),
    ).rejects.toThrow(/organisers/);
  });

  it("are five a team at most, with those who were asked", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "asha@example.org");
    for (const n of [1, 2, 3, 4]) {
      await inviteOwner(ds, ORG, T, "ta", `new${n}@example.org`);
    }
    // A sixth would sign in and own nothing, without a word.
    const full = /5 owners at most, with those who were asked/;
    await expect(
      inviteOwner(ds, ORG, T, "ta", "new5@example.org"),
    ).rejects.toThrow(full);
    // One with an account would take the place of somebody who was asked.
    await ds.insert("users_private", [
      { id: "member", email: "member@example.org" },
    ]);
    await expect(
      inviteOwner(ds, ORG, T, "ta", "member@example.org"),
    ).rejects.toThrow(full);
    // Whoever has a place already keeps it, and another team has its own.
    expect(
      (await inviteOwner(ds, ORG, T, "ta", "new4@example.org")).status,
    ).toBe("already_invited");
    expect(
      (await inviteOwner(ds, ORG, T, "ta", "asha@example.org")).status,
    ).toBe("already_owner");
    expect(
      (await inviteOwner(ds, ORG, T, "tb", "new5@example.org")).status,
    ).toBe("invited");

    // They come in no order: one of this team, and not of the other.
    const asked = await pendingOwners(ds, ORG, T);
    const { invite_id } = asked.find((o) => o.team_id === "ta")!;
    await cancelOwnerInvite(ds, ORG, T, invite_id, "ta");
    expect(
      (await inviteOwner(ds, ORG, T, "ta", "member@example.org")).status,
    ).toBe("added_owner");
  });

  it("are asked once, whichever organiser does it", async () => {
    await ds.insert("clubs", [{ id: "club", owner_id: "stranger" }]);
    await ds.update("tournaments", T, { club_id: "club" });
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "new@example.org");
    expect(
      (await inviteOwner(ds, "stranger", T, "ta", "new@example.org")).status,
    ).toBe("already_invited");
    expect(await pendingOwners(ds, ORG, T)).toHaveLength(1);
    expect(ds.all("invitations")).toHaveLength(1);
  });

  it("are asked by the address alone, and only by a whole one", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "tb", "New Owner <New@example.org>,");
    expect(await pendingOwners(ds, ORG, T)).toEqual([
      expect.objectContaining({ email: "new@example.org" }),
    ]);
    // An invitation to it would never find its person.
    await expect(
      inviteOwner(ds, ORG, T, "tb", "asha@example"),
    ).rejects.toThrow("This is not a whole email address");
  });
});

/** A finished auction: p1 and p2 with the Lions, p4 with the Tigers. */
async function finished() {
  await ready();
  await send({ type: "start" });
  for (const [player, team, amount] of [
    ["p1", "ta", 400],
    ["p2", "ta", 200],
    ["p4", "tb", 600],
  ] as const) {
    await send({ type: "next", player_id: player });
    await send({ type: "bid", team_id: team, amount });
    await send({ type: "sell" });
  }
  await send({ type: "finish" });
}

describe("trades", () => {
  it("move players with their prices, and a payment between the teams", async () => {
    await finished();
    await recordTrade(ds, ORG, T, {
      a: { team_id: "ta", player_ids: ["p1"] },
      b: { team_id: "tb", player_ids: ["p4"] },
      a_pays_b: 100,
      note: "Swap of openers",
    });
    const r = await results();
    expect(r.sales.map((s) => [s.player_id, s.team_id])).toEqual([
      ["p1", "tb"],
      ["p2", "ta"],
      ["p4", "ta"],
    ]);
    expect(r.trades).toHaveLength(1);
    expect((await live()).teams).toEqual([
      // Lions: p2 (200) + p4 (600) + 100 paid.
      { id: "ta", spent: 900, count: 2, cats: {} },
      // Tigers: p1 (400) - 100 received.
      { id: "tb", spent: 300, count: 1, cats: {} },
    ]);
  });

  it("count once when the same one is sent again", async () => {
    await finished();
    const pay = (request?: string) =>
      recordTrade(
        ds,
        ORG,
        T,
        {
          a: { team_id: "ta", player_ids: [] },
          b: { team_id: "tb", player_ids: [] },
          a_pays_b: 100,
        },
        request,
      );
    await pay("request-1");
    // The answer was lost on a weak signal, and the button pressed again.
    await pay("request-1");
    expect((await results()).trades).toHaveLength(1);
    expect((await results()).adjustments).toEqual({ ta: 100, tb: -100 });
    // Two payments of the same amount are two trades, and so they are for a
    // page that was open before trades had an id of their own.
    await pay("request-2");
    await pay();
    await pay();
    expect((await results()).adjustments).toEqual({ ta: 400, tb: -400 });
    await expect(pay("no id")).rejects.toThrow(/Try again/);
  });

  it("are refused for a player who is not in that team", async () => {
    await finished();
    await expect(
      recordTrade(ds, ORG, T, {
        a: { team_id: "ta", player_ids: ["p4"] },
        b: { team_id: "tb", player_ids: [] },
      }),
    ).rejects.toThrow(/not in that team/);
  });

  it("say which team could not hold it, and by how much", async () => {
    await finished();
    await expect(
      recordTrade(ds, ORG, T, {
        a: { team_id: "ta", player_ids: ["p1"] },
        b: { team_id: "tb", player_ids: ["p4"] },
        a_pays_b: 10_000,
      }),
    ).rejects.toThrow(/^Lions would be 800\spts short$/);
    expect((await results()).trades).toEqual([]);
  });
});

describe("squads into teams", () => {
  it("adds each player to their team's squad, once", async () => {
    await finished();
    // p4 (Tigers' own) stays; the Lions get nobody new; nothing to move
    // yet. Give the Tigers a Lions player to see an addition.
    await recordTrade(ds, ORG, T, {
      a: { team_id: "ta", player_ids: ["p2"] },
      b: { team_id: "tb", player_ids: [] },
    });
    const sync = await syncSquads(ds, ORG, T);
    expect(sync).toMatchObject({ added: 1, removed: 1, missing: [] });
    expect(sync.team_ids.sort()).toEqual(["ta", "tb"]);

    const tigers = await ds.query("team_players", [
      { field: "team_id", op: "==", value: "tb" },
    ]);
    expect(tigers.map((row) => row.user_id).sort()).toEqual([
      "p2",
      "p4",
      "p5",
      "p6",
    ]);
    const lions = await ds.query("team_players", [
      { field: "team_id", op: "==", value: "ta" },
    ]);
    // p3 was never in the auction's results and is left alone.
    expect(lions.map((row) => row.user_id).sort()).toEqual(["p1", "p3"]);
    // The team documents' rosters follow.
    const roster = (await ds.getById("teams", "tb"))!.roster as Doc[];
    expect(roster.map((entry) => entry.user_id)).toContain("p2");
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.squads_synced_at).toEqual(
      expect.any(String),
    );

    expect(await syncSquads(ds, ORG, T)).toMatchObject({
      added: 0,
      removed: 0,
    });
  });

  it("is the organisers' to run, with at least one player placed", async () => {
    await ready();
    await expect(syncSquads(ds, ORG, T)).rejects.toThrow(/No player/);
    await expect(syncSquads(ds, "stranger", T)).rejects.toThrow(/organisers/);
  });
});

describe("starting over and deleting", () => {
  it("keeps the setup and early placements, drops the bidding", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p6", "tb", 0);
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "sell" });

    const auction = await resetAuction(ds, ORG, T);
    expect(auction.status).toBe("setup");
    expect((await results()).sales.map((s) => s.player_id)).toEqual(["p6"]);
    expect(await ds.getById(AUCTION_LIVE, T)).toBeNull();
    expect(await ds.getById(AUCTION_LOTS, lotId(T, 1))).toBeNull();
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toHaveLength(6);
    // And it can start again.
    await send({ type: "start" });
    expect((await live()).lots).toBe(0);
  });

  it("does not go on saying that the squads are in the teams", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 0);
    await send({ type: "start" });
    await syncSquads(ds, ORG, T);
    const copied = async () =>
      auctionOf(await ds.getById(AUCTIONS, T))!.squads_synced_at;
    expect(await copied()).not.toBeNull();
    await resetAuction(ds, ORG, T);
    expect(await copied()).toBeNull();
  });

  it("puts a player placed early back in that team, though traded since", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 500);
    await placePlayer(ds, ORG, T, "p4", "tb", 700);
    await send({ type: "start" });
    const trade = (from: string, to: string) =>
      recordTrade(ds, ORG, T, {
        a: { team_id: to, player_ids: [] },
        b: { team_id: from, player_ids: ["p1"] },
        a_pays_b: 100,
      });
    await trade("ta", "tb");
    await trade("tb", "ta");
    await trade("ta", "tb");
    await resetAuction(ds, ORG, T);
    const r = await results();
    expect(r.sales.map((s) => [s.player_id, s.team_id, s.price])).toEqual([
      ["p1", "ta", 500],
      ["p4", "tb", 700],
    ]);
    expect([r.trades, r.adjustments]).toEqual([[], {}]);
  });

  it("removes every document with the tournament", async () => {
    await ready();
    await setRegistrationOpen(ds, ORG, T, true);
    await submitRegistration(ds, T, { name: "Ravi" });
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "sell" });
    await deleteAuction(ds, T);
    for (const table of [
      AUCTIONS,
      AUCTION_POOL,
      AUCTION_RESULTS,
      AUCTION_LIVE,
    ]) {
      expect(await ds.getById(table, T)).toBeNull();
    }
    expect(ds.all(AUCTION_LOTS)).toEqual([]);
    expect(ds.all(AUCTION_REGISTRATIONS)).toEqual([]);
  });
});

describe("an auction set up by mistake", () => {
  const DOCS = [AUCTIONS, AUCTION_POOL, AUCTION_RESULTS, AUCTION_LIVE];
  const left = async () =>
    (await Promise.all(DOCS.map((table) => ds.getById(table, T)))).filter(Boolean)
      .length;
  /** What the tournament's page goes by. */
  const status = async () => (await ds.getById("tournaments", T))!.auction_status;

  it("goes with what was entered, and another can be set up", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p6", "tb", 0);
    await inviteOwner(ds, ORG, T, "tb", "new@example.org");
    await setRegistrationOpen(ds, ORG, T, true);
    await submitRegistration(ds, T, { name: "Ravi" });
    expect(await status()).toBe("setup");

    await discardAuction(ds, ORG, T);
    expect(await left()).toBe(0);
    expect(ds.all(AUCTION_REGISTRATIONS)).toEqual([]);
    expect(await status()).toBeNull();
    // The team and the player are as they were.
    expect((await ds.getById("teams", "tb"))!.roster).toHaveLength(3);
    expect(await ds.getById("users", "p6")).toBeTruthy();
    // A tap sent again on a weak signal: gone is gone, not an error.
    await discardAuction(ds, ORG, T);

    expect((await createAuction(ds, ORG, T)).status).toBe("setup");
    expect(await status()).toBe("setup");
    // Whom the last one named by email has no team in this one.
    expect(await pendingOwners(ds, ORG, T)).toEqual([]);
  });

  it("goes only before the start, and only for an organiser", async () => {
    await ready();
    for (const uid of ["stranger", null]) {
      await expect(discardAuction(ds, uid, T)).rejects.toThrow(/organisers/);
    }
    for (const type of ["start", "pause", "finish"] as const) {
      await send({ type });
      await expect(discardAuction(ds, ORG, T)).rejects.toThrow(/has begun/);
    }
    expect(await status()).toBe("finished");
    expect(await left()).toBe(DOCS.length);
    // Started over, it is before its start again.
    await resetAuction(ds, ORG, T);
    await discardAuction(ds, ORG, T);
    expect(await left()).toBe(0);
  });

  it("leaves one alone that is set up while the last one is cleared away", async () => {
    await ready();
    const query = ds.query.bind(ds);
    let next: Promise<unknown> | undefined;
    vi.spyOn(ds, "query").mockImplementation(async (table, ...rest) => {
      if (table === AUCTION_REGISTRATIONS) await (next ??= createAuction(ds, ORG, T));
      return query(table, ...rest);
    });
    await discardAuction(ds, ORG, T);
    expect(next).toBeDefined();
    expect(await status()).toBe("setup");
    expect(await ds.getById(AUCTIONS, T)).toBeTruthy();
    expect(await ds.getById(AUCTION_POOL, T)).toBeTruthy();
  });
});

describe("registrations", () => {
  it("are taken only while the link is open", async () => {
    await createAuction(ds, ORG, T);
    await expect(submitRegistration(ds, T, { name: "Ravi" })).rejects.toThrow(
      /closed/,
    );
    await setRegistrationOpen(ds, ORG, T, true);
    await expect(submitRegistration(ds, T, { name: " " })).rejects.toThrow(
      /name/,
    );
    const first = await submitRegistration(ds, T, {
      name: "  Ravi   Kumar ",
      role: "bowler",
      batting_hand: "sideways",
      note: "Available on Sundays",
    });
    expect(first).toMatchObject({
      name: "Ravi Kumar",
      role: "bowler",
      batting_hand: null,
      status: "pending",
    });
    // The same request sent twice (a double tap) is one registration.
    const again = await submitRegistration(ds, T, {
      name: "ravi kumar",
      role: "bowler",
      note: "Available on Sundays",
    });
    expect(again.id).toBe(first.id);
    expect(ds.all(AUCTION_REGISTRATIONS)).toHaveLength(1);
    // Someone else of the same name is a second one.
    const namesake = await submitRegistration(ds, T, {
      name: "Ravi Kumar",
      role: "batter",
    });
    expect(namesake.id).not.toBe(first.id);
    expect(ds.all(AUCTION_REGISTRATIONS)).toHaveLength(2);
    // Nobody becomes a player by registering.
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toEqual([]);
  });

  it("are taken without a phone number, as the form promises", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const sent = await submitRegistration(ds, T, { name: "Asha Rao 98765 43210" });
    expect(sent).toMatchObject({ name: "Asha Rao", name_key: "asha rao" });
    await expect(submitRegistration(ds, T, { name: "98765 43210" })).rejects.toThrow("Enter your name");
    // One that has waited since before that.
    await ds.update(AUCTION_REGISTRATIONS, sent.id, { name: "Asha Rao 98765 43210" });
    // The organiser looks them up by the name in the list.
    expect(await listRegistrations(ds, ORG, T)).toMatchObject([{ name: "Asha Rao" }]);
    await approveRegistration(ds, ORG, T, sent.id, { create: true });
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players.map((p) => p.name)).toEqual(["Asha Rao"]);
    expect(JSON.stringify(ds.all("users"))).not.toContain("98765");
  });

  it("whose name is only a number get one from the organiser", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const { id } = await submitRegistration(ds, T, { name: "Asha Rao" });
    // From before a number was left out.
    await ds.update(AUCTION_REGISTRATIONS, id, { name: "98765 43210" });
    const add = (name?: string) =>
      approveRegistration(ds, ORG, T, id, { create: true, name });
    for (const none of [undefined, "", "asha@example.org"]) {
      await expect(add(none)).rejects.toThrow(
        new AuctionError(
          "That is a number or an address, not a name. Add them by their name under Players",
        ),
      );
    }
    await add("Asha Rao");
    expect(
      poolOf(await ds.getById(AUCTION_POOL, T))!.players.map((p) => p.name),
    ).toEqual(["Asha Rao"]);
    expect(await listRegistrations(ds, ORG, T)).toMatchObject([
      { status: "approved" },
    ]);
  });

  it("enter the pool when an organiser approves them", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const fresh = await submitRegistration(ds, T, {
      name: "Ravi Kumar",
      role: "bowler",
      bowling_style: "left_arm_orthodox",
    });
    const known = await submitRegistration(ds, T, { name: "Player p1" });
    const spam = await submitRegistration(ds, T, { name: "zzzz" });
    await expect(listRegistrations(ds, "stranger", T)).rejects.toThrow(
      /organisers/,
    );

    await approveRegistration(ds, ORG, T, fresh.id, { create: true });
    await approveRegistration(ds, ORG, T, known.id, { player_id: "p1" });
    await rejectRegistration(ds, ORG, T, spam.id);

    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.name)).toEqual([
      "Ravi Kumar",
      "Player p1",
    ]);
    expect(pool.players[0]).toMatchObject({
      role: "bowler",
      bowling_style: "left_arm_orthodox",
    });
    const made = await ds.getById("users", pool.players[0]!.id);
    expect(made).toMatchObject({
      full_name: "Ravi Kumar",
      is_placeholder: true,
    });

    const list = await listRegistrations(ds, ORG, T);
    expect(list.map((r) => r.status).sort()).toEqual([
      "approved",
      "approved",
      "rejected",
    ]);
    await expect(
      approveRegistration(ds, ORG, T, fresh.id, { create: true }),
    ).rejects.toThrow(/already decided/);
  });

  it.each([
    ["them", "no"],
    ["them", "new"],
    ["new", "no"],
    ["no", "them"],
  ] as const)(
    "are decided about by one of two organisers at once: '%s' and '%s'",
    async (...both) => {
      await createAuction(ds, ORG, T);
      await setRegistrationOpen(ds, ORG, T, true);
      const { id } = await submitRegistration(ds, T, { name: "Ravi Kumar" });
      // As for real: one after the other in the database.
      Object.assign(ds, { firestore: serializableFirestore(ds) });
      const decide = {
        them: () => approveRegistration(ds, ORG, T, id, { player_id: "p1" }),
        new: () => approveRegistration(ds, ORG, T, id, { create: true }),
        no: () => rejectRegistration(ds, ORG, T, id),
      };
      const said = await Promise.allSettled(both.map((what) => decide[what]()));
      expect(said.filter((answer) => answer.status === "rejected")).toEqual([
        {
          status: "rejected",
          reason: new AuctionError("This registration was already decided"),
        },
      ]);
      // What the list says of the name is what the pool has, and no more.
      const row = (await ds.getById(AUCTION_REGISTRATIONS, id))!;
      expect((await ds.getById(AUCTION_POOL, T))!.player_ids).toEqual(
        row.status === "approved" ? [row.player_id] : [],
      );
    },
  );
});

describe("a profile that changes id", () => {
  it("is followed into the pool, the results and the owners", async () => {
    await ready({ owner_bidding: true });
    await inviteOwner(ds, ORG, T, "ta", "asha@example.org");
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "sell" });
    await send({ type: "next", player_id: "p2" });

    await remapAuctionUser(ds, "p1", "account-1");
    await remapAuctionUser(ds, "p2", "account-2");
    await remapAuctionUser(ds, "owner-a", "owner-new");

    const pool = await ds.getById(AUCTION_POOL, T);
    expect((pool!.player_ids as string[]).slice(0, 2)).toEqual([
      "account-1",
      "account-2",
    ]);
    expect((await results()).sales[0]!.player_id).toBe("account-1");
    expect((await live()).lot!.player_id).toBe("account-2");
    expect((await live()).last!.player_id).toBe("account-1");
    expect((await ds.getById(AUCTION_LOTS, lotId(T, 2)))!.player_id).toBe(
      "account-2",
    );
    const auction = await ds.getById(AUCTIONS, T);
    expect(auction!.owner_ids).toEqual(["owner-new"]);
    // The lot on the block can still be sold to its new id.
    await send({ type: "bid", team_id: "tb", amount: 200 });
    await send({ type: "sell" });
    expect((await results()).sales[1]!.player_id).toBe("account-2");
  });
});

describe("rules changed mid-auction", () => {
  it("change between players while the auction runs, without a pause", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 300 });
    await send({ type: "sell" });
    const auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    await saveRules(ds, ORG, T, {
      ...auction.rules,
      unit: "money",
      increments: [{ from: 0, step: 200 }],
    });
    const after = auctionOf(await ds.getById(AUCTIONS, T))!;
    expect(after.status).toBe("live");
    expect(after.rules.unit).toBe("money");
    // The next player's bidding goes by the new step.
    await send({ type: "next", player_id: "p2" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await expect(
      send({ type: "bid", team_id: "tb", amount: 300 }),
    ).rejects.toThrow();
    await send({ type: "bid", team_id: "tb", amount: 400 });
    expect((await live()).lot!.amount).toBe(400);
  });
});

describe("two organisers changing the rules at once", () => {
  const CATEGORIES = [
    { id: "a", name: "Batters", base_price: 300, max_per_team: null },
    { id: "b", name: "Bowlers", base_price: 300, max_per_team: null },
  ];
  const rulesNow = async () =>
    auctionOf(await ds.getById(AUCTIONS, T))!.rules;

  it("keeps each one's change, as a save carries only its own rule", async () => {
    await ready();
    await saveRules(ds, ORG, T, { purse: 60_000 });
    // The second phone has not heard of the first save.
    await saveRules(ds, ORG, T, { min_squad: 2, max_squad: 9 });
    expect(await rulesNow()).toMatchObject({
      purse: 60_000,
      min_squad: 2,
      max_squad: 9,
    });
  });

  it("puts the categories in order without undoing one just added", async () => {
    await ready({ categories: CATEGORIES });
    await saveRules(ds, ORG, T, {
      category: { id: "", name: "Under 19", base_price: 200, max_per_team: 1 },
    });
    const added = (await rulesNow()).categories.at(-1)!;
    await updatePoolPlayer(ds, ORG, T, "p1", { category_id: added.id });
    // The form was opened before Under 19 was there.
    await saveRules(ds, ORG, T, {
      order: "category",
      category_order: ["b", "a", "gone"],
    });
    const rules = await rulesNow();
    expect(rules.order).toBe("category");
    expect(rules.categories.map((c) => c.id)).toEqual(["b", "a", added.id]);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.find((p) => p.id === "p1")!.category_id).toBe(added.id);
  });

  it("changes and removes one category, leaving the others", async () => {
    await ready({ categories: CATEGORIES });
    await saveRules(ds, ORG, T, { category: { ...CATEGORIES[0], base_price: 900 } });
    await saveRules(ds, ORG, T, { without_category: "b" });
    expect((await rulesNow()).categories).toEqual([
      { ...CATEGORIES[0], base_price: 900 },
    ]);
    // Removed by the other organiser meanwhile: it is not brought back.
    await expect(
      saveRules(ds, ORG, T, { category: CATEGORIES[1] }),
    ).rejects.toThrow(/removed/);
  });

  it("keeps both changes to one category, as a save may carry only its own", async () => {
    await ready({ categories: CATEGORIES });
    await saveRules(ds, ORG, T, { category: { id: "a", base_price: 900 } });
    await saveRules(ds, ORG, T, { category: { id: "a", name: "Openers" } });
    await saveRules(ds, ORG, T, { category: { id: "a", max_per_team: 2 } });
    expect((await rulesNow()).categories).toEqual([
      { id: "a", name: "Openers", base_price: 900, max_per_team: 2 },
      CATEGORIES[1],
    ]);
    // Emptied, the limit goes.
    await saveRules(ds, ORG, T, { category: { id: "a", max_per_team: null } });
    expect((await rulesNow()).categories[0]!.max_per_team).toBeNull();
  });

  it("forgets the category chosen on the day when the order changes", async () => {
    await ready({ order: "random", categories: CATEGORIES });
    await updatePoolPlayer(ds, ORG, T, "p1", { category_id: "a" });
    await send({ type: "start" });
    await send({ type: "next", from: "everyone" });
    await send({ type: "unsold" });
    expect((await live()).draw_from).toBe("everyone");
    const { version } = await live();
    await saveRules(ds, ORG, T, { purse: 70_000 });
    expect((await live()).draw_from).toBe("everyone");
    await saveRules(ds, ORG, T, { order: "category" });
    expect(await live()).toMatchObject({ draw_from: null, version: version + 1 });
  });
});

describe("what the review found", () => {
  it("does not change the rules with a player on the block", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 9_000 });
    await send({ type: "pause" });
    const auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    // A purse below the standing bid would otherwise be sold into.
    await expect(
      saveRules(ds, ORG, T, { ...auction.rules, purse: 5_000 }),
    ).rejects.toThrow(/on the block/);
    await send({ type: "undo" });
    await send({ type: "undo" });
    await saveRules(ds, ORG, T, { ...auction.rules, purse: 5_000 });
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.rules.purse).toBe(5_000);
  });

  it("does not lower a category's limit below what a team holds", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 300, max_per_team: 2 },
      ],
    });
    for (const p of ["p1", "p2"]) {
      await updatePoolPlayer(ds, ORG, T, p, { category_id: "m" });
      await placePlayer(ds, ORG, T, p, "ta", 300);
    }
    const auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    await expect(
      saveRules(ds, ORG, T, {
        ...auction.rules,
        categories: [
          { id: "m", name: "Marquee", base_price: 300, max_per_team: 1 },
        ],
      }),
    ).rejects.toThrow(/Lions already has 2 Marquee/);
  });

  it("never gives a new category the id of one just removed", async () => {
    await ready({
      categories: [
        { id: "", name: "Marquee", base_price: 900, max_per_team: null },
        { id: "", name: "Standard", base_price: 300, max_per_team: null },
      ],
    });
    let auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    const [marquee, standard] = auction.rules.categories;
    await updatePoolPlayer(ds, ORG, T, "p1", { category_id: standard!.id });
    // Standard goes and Under 19 comes in the same save.
    await saveRules(ds, ORG, T, {
      ...auction.rules,
      categories: [
        marquee,
        { id: "", name: "Under 19", base_price: 200, max_per_team: null },
      ],
    });
    auction = auctionOf(await ds.getById(AUCTIONS, T))!;
    expect(auction.rules.categories[1]!.id).not.toBe(standard!.id);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.find((p) => p.id === "p1")!.category_id).toBeNull();
  });

  it("copies squads only to teams the caller may add players to", async () => {
    // The Bears are somebody else's team, confirmed in this tournament.
    await ds.update("teams", "tc", { created_by: "stranger" });
    await ds.update("tournament_registrations", "r3", { status: "confirmed" });
    await ready();
    await placePlayer(ds, ORG, T, "p1", "tc", 0);
    await placePlayer(ds, ORG, T, "p4", "ta", 0);
    await send({ type: "start" });

    const byOrganiser = await syncSquads(ds, ORG, T);
    expect(byOrganiser.skipped).toEqual([{ team_id: "tc", name: "Bears" }]);
    expect(byOrganiser.added).toBe(1);
    const bears = () =>
      ds.query("team_players", [{ field: "team_id", op: "==", value: "tc" }]);
    expect(await bears()).toEqual([]);

    // Whoever runs the Bears copies their own squad; nobody else's.
    const byOwner = await syncSquads(ds, "stranger", T);
    expect(byOwner).toMatchObject({ added: 1, team_ids: ["tc"] });
    expect((await bears()).map((row) => row.user_id)).toEqual(["p1"]);
    await expect(syncSquads(ds, "member", T)).rejects.toThrow(AuctionError);
  });

  it("makes one player of a registration approved twice", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const registration = await submitRegistration(ds, T, {
      name: "Ravi Kumar",
    });
    const users = ds.all("users").length;
    // A double tap: both see it waiting.
    await Promise.all([
      approveRegistration(ds, ORG, T, registration.id, { create: true }),
      approveRegistration(ds, ORG, T, registration.id, { create: true }).catch(
        () => undefined,
      ),
    ]);
    expect(ds.all("users")).toHaveLength(users + 1);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.filter((p) => p.name === "Ravi Kumar")).toHaveLength(1);
  });

  it("counts only waiting registrations towards the limit", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const now = "2026-12-16T10:00:00.000Z";
    await ds.insert(
      AUCTION_REGISTRATIONS,
      Array.from({ length: 500 }, (_, i) => ({
        id: `old-${i}`,
        auction_id: T,
        name: `Old ${i}`,
        name_key: `old ${i}`,
        status: "rejected",
        created_at: now,
        updated_at: now,
      })),
    );
    await expect(
      submitRegistration(ds, T, { name: "Ravi Kumar" }),
    ).resolves.toMatchObject({ status: "pending" });
  });

  it("keeps an owner's invite apart from someone else's invite", async () => {
    await ready();
    await ds.insert("invitations", [
      {
        id: "theirs",
        email: "new@example.org",
        invited_by: "stranger",
        status: "pending",
        accepted_by: null,
        scorer_match_ids: [],
        streamer_match_ids: [],
      },
    ]);
    await inviteOwner(ds, ORG, T, "ta", "new@example.org");
    const theirs = await ds.getById("invitations", "theirs");
    expect(theirs!.auction_ids ?? []).toEqual([]);
    expect(await pendingOwners(ds, ORG, T)).toHaveLength(1);
  });

  it("starts lot numbers afresh after starting over, without reusing ids", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "sell" });
    const first = ds.all(AUCTION_LOTS).map((lot) => lot.id);
    await resetAuction(ds, ORG, T);
    expect(ds.all(AUCTION_LOTS)).toEqual([]);
    await send({ type: "start" });
    await send({ type: "next", player_id: "p2" });
    const second = ds.all(AUCTION_LOTS);
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ seq: 1, player_id: "p2" });
    expect(first).not.toContain(second[0]!.id);
    // And the new run's lot can be bid on and sold.
    await send({ type: "bid", team_id: "tb", amount: 200 });
    await send({ type: "sell" });
    expect((await results()).sales.map((s) => s.player_id)).toEqual(["p2"]);
  });

  it("keeps a bought player in the category of the sale when two profiles become one", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 2 },
      ],
    });
    await updatePoolPlayer(ds, ORG, T, "p2", { category_id: "m" });
    await send({ type: "start" });
    await send({ type: "next", player_id: "p2" });
    await send({ type: "bid", team_id: "ta", amount: 900 });
    await send({ type: "sell" });
    // Entered twice: the card that comes first in the pool is in no category.
    await remapAuctionUser(ds, "p2", "p1");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => [p.id, p.category_id])).toEqual([
      ["p1", "m"],
      ...["p3", "p4", "p5", "p6"].map((id) => [id, null]),
    ]);
  });

  it("recounts the teams when two profiles become one player", async () => {
    await ready();
    await send({ type: "start" });
    for (const [player, amount] of [
      ["p1", 400],
      ["p2", 300],
    ] as const) {
      await send({ type: "next", player_id: player });
      await send({ type: "bid", team_id: "ta", amount });
      await send({ type: "sell" });
    }
    // p2 turns out to be p1 entered twice: one sale stays.
    await remapAuctionUser(ds, "p2", "p1");
    expect((await results()).sales.map((s) => s.player_id)).toEqual(["p1"]);
    expect((await live()).teams.find((t) => t.id === "ta")).toMatchObject({
      spent: 400,
      count: 1,
    });
  });
});

describe("a new player added by name", () => {
  it("joins the pool as a player without an account, once", async () => {
    await createAuction(ds, ORG, T);
    const users = ds.all("users").length;
    const request = "11111111-aaaa-4bbb-8ccc-222222222222";
    const first = await createPoolPlayer(
      ds,
      ORG,
      T,
      "  Rahul   Sharma ",
      request,
    );
    // The same tap sent again (a slow answer, a second press).
    const again = await createPoolPlayer(ds, ORG, T, "Rahul Sharma", request);
    expect(first).toEqual({ added: 1, skipped: [] });
    expect(again.added).toBe(0);
    expect(ds.all("users")).toHaveLength(users + 1);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players).toEqual([
      expect.objectContaining({ name: "Rahul Sharma" }),
    ]);
    // The profile's id is the server's own, never the one the screen sent.
    const made = pool.players[0]!.id;
    expect(made).not.toBe(request);
    expect(await ds.getById("users", made)).toMatchObject({
      full_name: "Rahul Sharma",
      is_placeholder: true,
    });
    expect(await ds.getById("users", request)).toBeNull();
  });

  it("cannot be used to bring in someone else's player by their id", async () => {
    await createAuction(ds, ORG, T);
    // "outsider" is another team's player without an account. Sent as the
    // request's id it must not become the player.
    await createPoolPlayer(ds, ORG, T, "Somebody", "outsider");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.id)).not.toContain("outsider");
    expect(pool.players).toEqual([
      expect.objectContaining({ name: "Somebody" }),
    ]);
    expect((await ds.getById("users", "outsider"))!.full_name).toBe(
      "Player outsider",
    );
  });

  it("has no phone number or address on their public page", async () => {
    await createAuction(ds, ORG, T);
    await createPoolPlayer(ds, ORG, T, "Ola Reed +91 98765 43210", "req-12345678");
    await createPoolPlayer(ds, ORG, T, "Ivo Penn ivo@example.com", "req-12345679");
    await expect(
      createPoolPlayer(ds, ORG, T, "98765 43210", "req-12345670"),
    ).rejects.toThrow(/name/);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.name)).toEqual(["Ola Reed", "Ivo Penn"]);
    for (const { id, name } of pool.players) {
      expect((await ds.getById("users", id))!.full_name).toBe(name);
    }
  });

  it("is the organisers' to add, with a real name", async () => {
    await createAuction(ds, ORG, T);
    await expect(
      createPoolPlayer(ds, "stranger", T, "Rahul Sharma", "req-12345678"),
    ).rejects.toThrow(/organisers/);
    await expect(
      createPoolPlayer(ds, ORG, T, " ", "req-12345678"),
    ).rejects.toThrow(/name/);
    await expect(
      createPoolPlayer(ds, ORG, T, "Rahul Sharma", "a/b"),
    ).rejects.toThrow(AuctionError);
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toEqual([]);
  });
});

describe("what a command costs", () => {
  /** Reads and writes billed for one command, by collection. */
  async function costOf(action: AuctionAction) {
    // The screen already holds the state it sends against.
    const rev = (await live()).rev;
    const reads = { ...ds.readsByTable };
    const writes = { ...ds.writesByTable };
    n += 1;
    await runCommand(ds, ORGANISER, T, { ...action, id: `cost-${n}`, rev });
    const delta = (now: Record<string, number>, was: Record<string, number>) =>
      Object.fromEntries(
        Object.entries(now)
          .map(([table, n]) => [table, n - (was[table] ?? 0)] as const)
          .filter(([, n]) => n > 0),
      );
    return {
      reads: delta(ds.readsByTable, reads),
      writes: delta(ds.writesByTable, writes),
    };
  }

  it("is a few documents, however many players there are", async () => {
    await ready();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    // A bid: the auction, the live document and the lot. Never the pool.
    expect(await costOf({ type: "bid", team_id: "ta", amount: 200 })).toEqual({
      reads: { auctions: 1, auction_live: 1, auction_lots: 1 },
      writes: { auction_live: 1, auction_lots: 1 },
    });
    // A sale adds the results.
    expect(await costOf({ type: "sell" })).toEqual({
      reads: {
        auctions: 1,
        auction_live: 1,
        auction_lots: 1,
        auction_results: 1,
      },
      writes: { auction_live: 1, auction_lots: 1, auction_results: 1 },
    });
    // The next player: the pool is read once, to find them, and their
    // profile and career figures, theirs alone, to see what changed.
    const next = {
      auctions: 1,
      auction_live: 1,
      auction_pool: 1,
      auction_results: 1,
      users: 1,
      player_career_stats: 1,
    };
    expect(await costOf({ type: "next", player_id: "p2" })).toEqual({
      reads: next,
      writes: { auction_live: 1, auction_lots: 1 },
    });
    await send({ type: "unsold" });
    // The pool, which every screen follows, is written only for a change.
    await ds.insert("player_career_stats", [{ id: "p3", total_runs: 45 }]);
    expect(await costOf({ type: "next", player_id: "p3" })).toEqual({
      reads: next,
      writes: { auction_live: 1, auction_lots: 1, auction_pool: 1 },
    });
    // The big screen's view: the live document alone is written.
    expect((await costOf({ type: "screen", screen: "purses" })).writes).toEqual(
      {
        auction_live: 1,
      },
    );
  });
});

describe("an invite that names an auction's owner", () => {
  it("is revoked by its sender or the auction's organiser, nobody else", async () => {
    await ready();
    await inviteOwner(ds, ORG, T, "ta", "new@example.org");
    const [invite] = await pendingOwners(ds, ORG, T);
    await expect(
      revokeInvitation(ds, "stranger", invite!.invite_id),
    ).rejects.toThrow(/Only the person who sent/);
    expect((await revokeInvitation(ds, ORG, invite!.invite_id)).status).toBe(
      "revoked",
    );
    expect(await pendingOwners(ds, ORG, T)).toEqual([]);
  });
});

describe("several new players added from a list", () => {
  /** Nobody of these names is on OpenScorer, except "Ravi Kumar". */
  const similarTo = async (name: string) =>
    /^ravi kumar$/i.test(name) ? "Ravi Kumar" : null;

  it("adds the new names and holds back the ones that may be someone", async () => {
    await createAuction(ds, ORG, T);
    await addPoolPlayers(ds, ORG, T, ["p1"]);
    const result = await createPoolPlayers(
      ds,
      ORG,
      T,
      [
        " Imran  Qureshi ",
        "Sandeep Patil",
        "Sandip Patil", // sounds like the one above
        "Ravi Kumar", // already on OpenScorer
        "Player p1", // already in the pool
        "x", // not a name
      ],
      similarTo,
    );
    expect(result.added).toEqual(["Imran Qureshi", "Sandeep Patil"]);
    expect(result.held.map((h) => h.name)).toEqual([
      "Sandip Patil",
      "Ravi Kumar",
      "Player p1",
    ]);
    expect(result.held[0]!.reason).toMatch(/Sandeep Patil/);
    expect(result.held[1]!.reason).toMatch(/already on OpenScorer/);
    expect(result.held[2]!.reason).toMatch(/pool/);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.name)).toEqual([
      "Player p1",
      "Imran Qureshi",
      "Sandeep Patil",
    ]);
  });

  it("goes by the names alone where phone numbers come with them", async () => {
    await createAuction(ds, ORG, T);
    const add = (names: string[]) =>
      createPoolPlayers(ds, ORG, T, names, similarTo);
    await add(["Sandeep Patil"]);
    const users = ds.all("users").length;
    const result = await add([
      "Imran Qureshi 98765 43210",
      "Sandeep Patil 98765 43210",
      "98765 43210",
    ]);
    expect(result.added).toEqual(["Imran Qureshi"]);
    expect(result.held.map((h) => h.name)).toEqual(["Sandeep Patil"]);
    expect(ds.all("users")).toHaveLength(users + 1);
  });

  it("makes nobody twice when the same list is sent again", async () => {
    await createAuction(ds, ORG, T);
    const names = ["Imran Qureshi", "Sandeep Patil"];
    await createPoolPlayers(ds, ORG, T, names, similarTo);
    const users = ds.all("users").length;
    const again = await createPoolPlayers(ds, ORG, T, names, similarTo);
    expect(again.added).toEqual([]);
    expect(again.held).toHaveLength(2);
    expect(ds.all("users")).toHaveLength(users);
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toHaveLength(2);
  });

  it("counts the names only for an organiser with a real list", async () => {
    await createAuction(ds, ORG, T);
    const spend = vi.fn(async () => undefined);
    const add = (uid: string, names: unknown) =>
      createPoolPlayers(ds, uid, T, names as string[], similarTo, spend);
    await expect(add("stranger", ["Imran Qureshi"])).rejects.toThrow(
      /organisers/,
    );
    await expect(add(ORG, { length: -1000 })).rejects.toThrow(/name/);
    expect(spend).not.toHaveBeenCalled();
    await add(ORG, ["Imran Qureshi", "Sandeep Patil", "x"]);
    expect(spend.mock.calls).toEqual([[2]]);
  });

  it("makes nobody when the day's limit is reached", async () => {
    await createAuction(ds, ORG, T);
    const users = ds.all("users").length;
    await expect(
      createPoolPlayers(ds, ORG, T, ["Imran Qureshi"], similarTo, async () => {
        throw new AuctionError("You have reached today's limit");
      }),
    ).rejects.toThrow(/limit/);
    expect(ds.all("users")).toHaveLength(users);
  });

  it("never reads a failed look-up as a new name", async () => {
    await createAuction(ds, ORG, T);
    await expect(
      createPoolPlayers(ds, ORG, T, ["Imran Qureshi"], async () => {
        throw new AuctionError("Could not check the names. Try again");
      }),
    ).rejects.toThrow(/Could not check/);
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toEqual([]);
  });

  it("is the organisers', a list of up to fifty", async () => {
    await createAuction(ds, ORG, T);
    await expect(
      createPoolPlayers(ds, "stranger", T, ["Imran Qureshi"], similarTo),
    ).rejects.toThrow(/organisers/);
    await expect(
      createPoolPlayers(
        ds,
        ORG,
        T,
        Array.from({ length: 51 }, (_, i) => `Player Number ${i}`),
        similarTo,
      ),
    ).rejects.toThrow(/50/);
    await expect(
      createPoolPlayers(ds, ORG, T, [" "], similarTo),
    ).rejects.toThrow(/name/);
  });
});

describe("a pool that is full", () => {
  /** Fills the pool to its limit without making 400 profiles. */
  async function fill() {
    await createAuction(ds, ORG, T);
    const pool = (await ds.getById(AUCTION_POOL, T))!;
    const players = Array.from({ length: 400 }, (_, i) => ({
      id: `full-${i}`,
      name: `Filler ${i}`,
    }));
    await ds.update(AUCTION_POOL, T, {
      ...pool,
      players,
      player_ids: players.map((p) => p.id),
    });
  }

  it("takes no new player by name, and makes no profile for one", async () => {
    await fill();
    const users = ds.all("users").length;
    await expect(
      createPoolPlayer(ds, ORG, T, "Rahul Sharma", "11111111-aaaa-4bbb-8ccc"),
    ).rejects.toThrow(/up to 400/);
    await expect(
      createPoolPlayers(ds, ORG, T, ["Imran Qureshi"], async () => null),
    ).rejects.toThrow(/up to 400/);
    expect(ds.all("users")).toHaveLength(users);
  });

  it("takes no name that was sent in, and makes no profile for it", async () => {
    await fill();
    await setRegistrationOpen(ds, ORG, T, true);
    const sent = await submitRegistration(ds, T, { name: "Rahul Sharma" });
    const users = ds.all("users").length;
    const approve = () =>
      approveRegistration(ds, ORG, T, sent.id, { create: true });
    await expect(approve()).rejects.toThrow(/up to 400/);
    expect(ds.all("users")).toHaveLength(users);

    // Theirs is the last place, and the try before ended half way.
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    await ds.update(AUCTION_POOL, T, { players: pool.players.slice(1) });
    await approve();
    await ds.update(AUCTION_REGISTRATIONS, sent.id, { status: "pending" });
    await approve();
    expect(await listRegistrations(ds, ORG, T)).toMatchObject([
      { status: "approved", player_id: sent.id },
    ]);
  });
});

describe("an auction that is over", () => {
  it("makes no profile for a name that was sent in", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const sent = await submitRegistration(ds, T, { name: "Rahul Sharma" });
    await ds.update(AUCTIONS, T, { status: "finished" });
    const users = ds.all("users").length;
    await expect(
      approveRegistration(ds, ORG, T, sent.id, { create: true }),
    ).rejects.toThrow(/finished/);
    expect(ds.all("users")).toHaveLength(users);
  });

  it("changes nobody's category or price any more", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: null },
      ],
    });
    await send({ type: "start" });
    await send({ type: "finish" });
    const before = poolOf(await ds.getById(AUCTION_POOL, T));
    await expect(
      setPlayersCategory(ds, ORG, T, ["p1", "p2"], "m"),
    ).rejects.toThrow("The auction has finished");
    await expect(
      updatePoolPlayer(ds, ORG, T, "p1", { base_price: 500 }),
    ).rejects.toThrow("The auction has finished");
    expect(poolOf(await ds.getById(AUCTION_POOL, T))).toEqual(before);
    // Opened again, it can be put right.
    await send({ type: "reopen" });
    await setPlayersCategory(ds, ORG, T, ["p1", "p2"], "m");
    await updatePoolPlayer(ds, ORG, T, "p1", { base_price: 500 });
    const [first] = poolOf(await ds.getById(AUCTION_POOL, T))!.players;
    expect(first).toMatchObject({ category_id: "m", base_price: 500 });
  });
});

describe("squads copied by two people at once", () => {
  it("leave one row for each player in a team", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 0);
    await placePlayer(ds, ORG, T, "p4", "ta", 0);
    await send({ type: "start" });
    await Promise.all([syncSquads(ds, ORG, T), syncSquads(ds, ORG, T)]);
    const rows = await ds.query("team_players", [
      { field: "team_id", op: "==", value: "ta" },
    ]);
    const held = rows.map((row) => String(row.user_id)).sort();
    expect(held).toEqual([...new Set(held)]);
    expect(held).toEqual(expect.arrayContaining(["p1", "p4"]));
  });
});

describe("an organiser who runs none of the teams", () => {
  it("is told so, and the squads are not marked as copied", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 0);
    await send({ type: "start" });
    // Every team in the auction is somebody else's.
    for (const team of auctionOf(await ds.getById(AUCTIONS, T))!.teams) {
      await ds.update("teams", team.id, { created_by: "stranger" });
    }
    const sync = await syncSquads(ds, ORG, T);
    expect(sync).toMatchObject({ added: 0, removed: 0, covered: 0 });
    expect(sync.skipped.length).toBeGreaterThan(0);
    expect(
      auctionOf(await ds.getById(AUCTIONS, T))!.squads_synced_at,
    ).toBeNull();
  });
});

describe("a player's figures", () => {
  it("are all taken when the player joins the pool", async () => {
    await createAuction(ds, ORG, T);
    await addPoolPlayers(ds, ORG, T, ["p2"]);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players[0]!.stats).toEqual({
      matches: 20,
      runs: 612,
      wickets: 17,
      strike_rate: 128.57,
      economy: 7.5,
      innings: 18,
      not_outs: 3,
      highest: 88,
      highest_not_out: true,
      average: 40.8,
      fours: 61,
      sixes: 22,
      fifties: 4,
      hundreds: 0,
      bowling_innings: 15,
      overs: 41.2,
      best: "4/21",
      bowling_average: 18.24,
      five_fors: 0,
      catches: 9,
      stumpings: 1,
      run_outs: 2,
    });
  });

  it("are updated by the organiser, with the photo and the role", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
      ],
    });
    await updatePoolPlayer(ds, ORG, T, "p3", {
      category_id: "m",
      base_price: 1_500,
    });
    // Since they were added: a match played, a photo, a role.
    await ds.insert("player_career_stats", [
      { id: "p3", total_matches: 1, total_runs: 45, total_wickets: 0 },
    ]);
    await ds.update("users", "p3", {
      full_name: "Renamed",
      avatar_url: "https://example.org/p3.jpg",
      playing_role: "batter",
    });
    await ds.delete("users", "p5");
    expect(await refreshPoolFigures(ds, ORG, T)).toEqual({ updated: 5 });
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    const p3 = pool.players.find((p) => p.id === "p3")!;
    expect(p3).toMatchObject({
      // The name the auction knows them by, and what the organiser set.
      name: "Player p3",
      category_id: "m",
      base_price: 1_500,
      avatar_url: "https://example.org/p3.jpg",
      role: "batter",
      stats: expect.objectContaining({ matches: 1, runs: 45 }),
    });
    // A profile that has gone keeps the card it had.
    expect(pool.players.find((p) => p.id === "p5")).toMatchObject({
      name: "Player p5",
    });
  });

  it("carry a team's photo as soon as it is uploaded, changed or taken down", async () => {
    await ready();
    await send({ type: "start" });
    const saves = derivedFieldsDataSource(ds);
    const shown = async () =>
      auctionOf(await ds.getById(AUCTIONS, T))!.teams.map((t) => t.logo_url);
    expect(await shown()).toEqual([null, null]);
    await saves.update("teams", "ta", { logo_url: "https://example.org/a.jpg" });
    expect(await shown()).toEqual(["https://example.org/a.jpg", null]);
    const before = auctionOf(await ds.getById(AUCTIONS, T))!;
    // Nothing else of the auction moves, and an unrelated edit writes nothing.
    expect(before.status).toBe("live");
    await saves.update("teams", "ta", { description: "Home side" });
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.version).toBe(
      before.version,
    );
    await saves.update("teams", "ta", { logo_url: null });
    expect(await shown()).toEqual([null, null]);
  });

  it("carry a team's new name, short name and colour as well", async () => {
    await ready();
    await send({ type: "start" });
    const saves = derivedFieldsDataSource(ds);
    const teamA = async () => auctionOf(await ds.getById(AUCTIONS, T))!.teams.find((t) => t.id === "ta")!;
    const { owners } = await teamA();
    // The form sends all it has.
    await saves.update("teams", "ta", { name: "Harbour Lions", short_name: "HAR", description: "", primary_color: "#0f766e" });
    expect(await teamA()).toEqual({ id: "ta", name: "Harbour Lions", short_name: "HAR", logo_url: null, primary_color: "#0f766e", owners });
    const { version } = auctionOf(await ds.getById(AUCTIONS, T))!;
    await saves.update("teams", "ta", { name: "Harbour Lions", short_name: "HAR", description: "Home side", primary_color: "#0f766e" });
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.version).toBe(version);
  });

  it("go by the tournament's name of today", async () => {
    await ready();
    const saves = derivedFieldsDataSource(ds);
    await saves.update("tournaments", T, { name: "Harbour Cup" });
    expect(auctionOf(await ds.getById(AUCTIONS, T))!.name).toBe("Harbour Cup");
    // One without an auction is not looked for.
    await ds.insert("tournaments", [{ id: "plain", name: "Plain Cup" }]);
    const reads = vi.spyOn(ds, "getById");
    await saves.update("tournaments", "plain", { name: "Plainer Cup" });
    expect(reads.mock.calls.map(([table]) => table)).toEqual(["tournaments"]);
    vi.restoreAllMocks();
  });

  it("call a player what they call themselves now, not whom the organiser named or who was sold", async () => {
    await ready();
    await placePlayer(ds, ORG, T, "p1", "ta", 0);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    await ds.update(AUCTION_POOL, T, { players: pool.players.map((p) => (p.id === "p3" ? { ...p, name: "Asha Rao" } : p)) });
    const saves = derivedFieldsDataSource(ds);
    for (const id of ["p1", "p2", "p3"]) await saves.update("users", id, { full_name: `Renamed ${id}` });
    const names = new Map(poolOf(await ds.getById(AUCTION_POOL, T))!.players.map((p) => [p.id, p.name]));
    expect([names.get("p1"), names.get("p2"), names.get("p3")]).toEqual(["Renamed p1", "Renamed p2", "Asha Rao"]);
    const [sale] = (await results()).sales;
    expect(sale).toMatchObject({ player_id: "p1", name: "Player p1" });
  });

  /** Saves a new photo for `id` right after the first read of figures. */
  function photoChangesMidway(id: string, url: string) {
    const read = ds.getByIds.bind(ds);
    let done = false;
    vi.spyOn(ds, "getByIds").mockImplementation(async (table, ids) => {
      const rows = await read(table, ids);
      if (table === "player_career_stats" && !done) {
        done = true;
        await ds.update("users", id, { avatar_url: url });
      }
      return rows;
    });
  }

  it("never bring back a photo replaced while they were being read", async () => {
    await createAuction(ds, ORG, T);
    photoChangesMidway("p1", "https://example.org/new.jpg");
    await addPoolPlayers(ds, ORG, T, ["p1", "p2"]);
    const photoOf = async (id: string) =>
      poolOf(await ds.getById(AUCTION_POOL, T))!.players.find(
        (p) => p.id === id,
      )!.avatar_url;
    expect(await photoOf("p1")).toBe("https://example.org/new.jpg");

    vi.restoreAllMocks();
    photoChangesMidway("p2", "https://example.org/newer.jpg");
    await refreshPoolFigures(ds, ORG, T);
    expect(await photoOf("p2")).toBe("https://example.org/newer.jpg");
    vi.restoreAllMocks();
  });

  it("are kept when the profile has none to give", async () => {
    await createAuction(ds, ORG, T);
    await addPoolPlayers(ds, ORG, T, ["p1"]);
    await ds.delete("player_career_stats", "p1");
    await refreshPoolFigures(ds, ORG, T);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players[0]!.stats).toMatchObject({ matches: 12, runs: 340 });
  });

  const cardOf = async (id: string) =>
    poolOf(await ds.getById(AUCTION_POOL, T))!.players.find(
      (p) => p.id === id,
    )!;
  /** A match finished: `id` has a row saying so, with this many runs. */
  async function plays(id: string, runs: number) {
    await ds.delete("player_career_stats", id);
    await ds.insert("player_career_stats", [
      { id, total_matches: 40, total_runs: runs, total_wickets: 3 },
    ]);
  }

  it("are everybody's latest once the auction starts", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
      ],
    });
    await updatePoolPlayer(ds, ORG, T, "p1", {
      category_id: "m",
      base_price: 1_500,
    });
    await plays("p1", 500);
    await plays("p4", 77);
    await ds.update("users", "p4", { playing_role: "bowler" });
    await send({ type: "start" });
    expect(await cardOf("p1")).toMatchObject({
      category_id: "m",
      base_price: 1_500,
      stats: expect.objectContaining({ matches: 40, runs: 500 }),
    });
    expect(await cardOf("p4")).toMatchObject({
      role: "bowler",
      stats: expect.objectContaining({ runs: 77 }),
    });
    expect((await live()).status).toBe("live");
  });

  it("do not hold the start up when they cannot be read", async () => {
    await ready();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(ds, "getByIds").mockRejectedValue(new Error("unavailable"));
    expect(await send({ type: "start" })).toMatchObject({ status: "applied" });
    vi.restoreAllMocks();
    log.mockRestore();
    expect((await live()).status).toBe("live");
    // Whoever comes up is brought up to date all the same.
    await plays("p1", 500);
    await send({ type: "next", player_id: "p1" });
    expect((await cardOf("p1")).stats).toMatchObject({ runs: 500 });
  });

  it("are the latest of whoever comes up, and nobody else's change", async () => {
    await ready({ order: "random" });
    await send({ type: "start" });
    // Matches played while the auction runs.
    await plays("p1", 500);
    await plays("p2", 900);
    const other = await cardOf("p2");
    // Named, or picked by the order: the first of the pool here.
    await send({ type: "next" });
    expect((await live()).lot?.player_id).toBe("p1");
    expect((await cardOf("p1")).stats).toMatchObject({
      matches: 40,
      runs: 500,
    });
    expect(await cardOf("p2")).toEqual(other);
    expect(poolOf(await ds.getById(AUCTION_POOL, T))!.players).toHaveLength(6);
  });

  it("stay as held when whoever comes up has no profile left", async () => {
    await ready();
    await send({ type: "start" });
    const held = await cardOf("p1");
    await ds.delete("users", "p1");
    await ds.delete("player_career_stats", "p1");
    await send({ type: "next", player_id: "p1" });
    expect((await live()).lot?.player_id).toBe("p1");
    expect(await cardOf("p1")).toEqual(held);
  });

  it("are the organisers' to update", async () => {
    await ready();
    await expect(refreshPoolFigures(ds, "stranger", T)).rejects.toThrow(
      /organisers/,
    );
  });
});

describe("a new player who was somebody already", () => {
  it("is merged into them: their place, price and sale go to the player", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 2 },
      ],
    });
    await removePoolPlayer(ds, ORG, T, "p2");
    const made = await newOne();
    expect(
      poolOf(await ds.getById(AUCTION_POOL, T))!.players.find(
        (p) => p.id === made,
      )!.added_new,
    ).toBe(true);
    await updatePoolPlayer(ds, ORG, T, made, {
      category_id: "m",
      base_price: 1_000,
    });
    await send({ type: "start" });
    await send({ type: "next", player_id: made });
    await send({ type: "bid", team_id: "ta", amount: 1_000 });
    await send({ type: "sell" });

    expect(await mergePoolPlayer(ds, ORG, T, made, "p2")).toEqual({
      name: "Player p2",
    });
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.id)).not.toContain(made);
    expect(pool.players.find((p) => p.id === "p2")).toMatchObject({
      name: "Player p2",
      category_id: "m",
      base_price: 1_000,
      stats: expect.objectContaining({ matches: 20 }),
    });
    expect((await results()).sales).toEqual([
      expect.objectContaining({
        player_id: "p2",
        name: "Player p2",
        team_id: "ta",
        price: 1_000,
      }),
    ]);
    expect((await live()).last).toMatchObject({
      player_id: "p2",
      name: "Player p2",
    });
    // The profile the auction made is gone.
    expect(await ds.getById("users", made)).toBeNull();
    expect(await ds.getById("users_private", made)).toBeNull();
  });

  it("can be one with another new one first, and is still the auction's", async () => {
    await ready();
    const made = await newOne();
    await createPoolPlayer(ds, ORG, T, "Rahul Sharma", `${REQUEST}-2`);
    const second = poolOf(await ds.getById(AUCTION_POOL, T))!.players.at(-1)!.id;
    await mergePoolPlayer(ds, ORG, T, made, second);
    await mergePoolPlayer(ds, ORG, T, second, "p2");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
  });

  it("is that somebody, not a player the auction made, when they are added once more", async () => {
    await ready();
    const made = await newOne();
    await removePoolPlayer(ds, ORG, T, made);
    // Put together with them on a team's page.
    await ds.delete("users", made);
    await ds.insert("player_merges", [{ id: made, to: "outsider", matches: [], squads: [], profile: {} }]);
    await createPoolPlayer(ds, ORG, T, "Rahul S", REQUEST);
    const last = poolOf(await ds.getById(AUCTION_POOL, T))!.players.at(-1)!;
    expect(last.id).toBe("outsider");
    expect(last).not.toHaveProperty("added_new");
  });

  it("points an approved registration at the player", async () => {
    await createAuction(ds, ORG, T);
    await setRegistrationOpen(ds, ORG, T, true);
    const sent = await submitRegistration(ds, T, { name: "Ravi K" });
    await approveRegistration(ds, ORG, T, sent.id, { create: true });
    const made = (await ds.getById(AUCTION_REGISTRATIONS, sent.id))!
      .player_id as string;
    await mergePoolPlayer(ds, ORG, T, made, "p1");
    expect((await ds.getById(AUCTION_REGISTRATIONS, sent.id))!.player_id).toBe(
      "p1",
    );
    expect((await ds.getById(AUCTION_POOL, T))!.player_ids).toEqual(["p1"]);
  });

  it("keeps the player's own place when they are in the pool already", async () => {
    await ready();
    await updatePoolPlayer(ds, ORG, T, "p2", { base_price: 700 });
    const made = await newOne();
    await mergePoolPlayer(ds, ORG, T, made, "p2");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.filter((p) => p.id === "p2")).toEqual([
      expect.objectContaining({ base_price: 700 }),
    ]);
    expect(pool.players).toHaveLength(6);
  });

  it("keeps every screen's results in step with the live document", async () => {
    await ready();
    await removePoolPlayer(ds, ORG, T, "p2");
    const made = await newOne();
    await send({ type: "start" });
    await send({ type: "next", player_id: made });
    await send({ type: "bid", team_id: "ta", amount: 200 });
    await send({ type: "sell" });
    await mergePoolPlayer(ds, ORG, T, made, "p2");
    expect((await live()).results_version).toBe((await results()).version);
  });

  it("gives the player the category and price set for the new one, where they had none", async () => {
    await ready({
      categories: [
        { id: "m", name: "Marquee", base_price: 900, max_per_team: 2 },
      ],
    });
    const made = await newOne();
    await updatePoolPlayer(ds, ORG, T, made, {
      category_id: "m",
      base_price: 1_000,
    });
    await mergePoolPlayer(ds, ORG, T, made, "p2");
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.find((p) => p.id === "p2")).toMatchObject({
      category_id: "m",
      base_price: 1_000,
    });
  });

  it("stays in the category the sale was made in, whoever of the two was sold", async () => {
    const categories = [
      { id: "m", name: "Marquee", base_price: 900, max_per_team: 2 },
    ];
    for (const sold of ["made", "p2"]) {
      ds = seed();
      await ready({ categories });
      const made = await newOne();
      const [up, other] = sold === "p2" ? ["p2", made] : [made, "p2"];
      await updatePoolPlayer(ds, ORG, T, other, { category_id: "m" });
      await send({ type: "start" });
      await send({ type: "next", player_id: up });
      await send({ type: "bid", team_id: "ta", amount: 200 });
      await send({ type: "sell" });
      await mergePoolPlayer(ds, ORG, T, made, "p2");
      const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
      expect([
        pool.players.find((p) => p.id === "p2")!.category_id,
        (await results()).sales[0]!.category_id,
      ]).toEqual([null, null]);
    }
  });

  it("may be another team's player without an account", async () => {
    await ready();
    const made = await newOne();
    await mergePoolPlayer(ds, ORG, T, made, "outsider");
    expect((await ds.getById(AUCTION_POOL, T))!.player_ids).toContain("outsider");
    expect(await ds.getById("users", made)).toBeNull();
  });

  it("is refused when both came up in the auction", async () => {
    await ready();
    const made = await newOne();
    await send({ type: "start" });
    for (const player of [made, "p2"]) {
      await send({ type: "next", player_id: player });
      await send({ type: "unsold" });
    }
    await expect(mergePoolPlayer(ds, ORG, T, made, "p2")).rejects.toThrow(
      /both came up/,
    );
    expect(await ds.getById("users", made)).not.toBeNull();
  });

  it("is refused while either is on the block", async () => {
    await ready();
    const made = await newOne();
    await send({ type: "start" });
    await send({ type: "next", player_id: "p2" });
    await expect(mergePoolPlayer(ds, ORG, T, made, "p2")).rejects.toThrow(
      /on the block/,
    );
  });

  it("is only for a profile this auction made, with nothing else to it", async () => {
    await ready();
    // A player who came from a team's squad.
    await expect(mergePoolPlayer(ds, ORG, T, "p1", "p2")).rejects.toThrow(
      /added as a new player/,
    );
    const made = await newOne();
    // Once in a squad, the team's page is where they are merged.
    await ds.insert("team_players", [squadRow("ta", made)]);
    await expect(mergePoolPlayer(ds, ORG, T, made, "p2")).rejects.toThrow(
      /team's page/,
    );
    await ds.delete("team_players", `ta_${made}`);
    // Nor someone who has played since.
    await ds.insert("player_matches", [
      { id: `m1_${made}`, match_id: "m1", user_id: made },
    ]);
    await expect(mergePoolPlayer(ds, ORG, T, made, "p2")).rejects.toThrow(
      /played/,
    );
  });

  it("is the organisers' to do, into a player who exists", async () => {
    await ready();
    const made = await newOne();
    await expect(
      mergePoolPlayer(ds, "stranger", T, made, "p2"),
    ).rejects.toThrow(/organisers/);
    await expect(mergePoolPlayer(ds, ORG, T, made, "nobody")).rejects.toThrow(
      /no longer/,
    );
    await expect(mergePoolPlayer(ds, ORG, T, made, made)).rejects.toThrow(
      AuctionError,
    );
  });
});

describe("players put in a category together", () => {
  const MARQUEE = {
    categories: [
      { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
    ],
  };

  it("go in, and come out to no category", async () => {
    await ready(MARQUEE);
    expect(
      await setPlayersCategory(ds, ORG, T, ["p1", "p2", "p3"], "m"),
    ).toEqual({ updated: 3, skipped: [] });
    let pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(
      pool.players.filter((p) => p.category_id === "m").map((p) => p.id),
    ).toEqual(["p1", "p2", "p3"]);
    await setPlayersCategory(ds, ORG, T, ["p2"], null);
    pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.find((p) => p.id === "p2")!.category_id).toBeNull();
  });

  it("leaves a player already in a team, or on the block, as they are", async () => {
    await ready(MARQUEE);
    await placePlayer(ds, ORG, T, "p1", "ta", 500);
    await send({ type: "start" });
    await send({ type: "next", player_id: "p2" });
    const result = await setPlayersCategory(
      ds,
      ORG,
      T,
      ["p1", "p2", "p3"],
      "m",
    );
    expect(result.updated).toBe(1);
    expect(result.skipped).toEqual([
      { id: "p1", name: "Player p1", reason: "Already in a team" },
      { id: "p2", name: "Player p2", reason: "On the block" },
    ]);
    const pool = poolOf(await ds.getById(AUCTION_POOL, T))!;
    expect(pool.players.find((p) => p.id === "p1")!.category_id).toBeNull();
  });

  it("ends the Undo that would bring a player back up in the old one", async () => {
    await ready({
      categories: [
        ...MARQUEE.categories,
        { id: "s", name: "Standard", base_price: 300, max_per_team: null },
      ],
    });
    await setPlayersCategory(ds, ORG, T, ["p1", "p2", "p3"], "s");
    await send({ type: "start" });
    await send({ type: "next", player_id: "p1" });
    await send({ type: "unsold" });
    // Not with somebody else's, nor where nothing changes for them.
    await setPlayersCategory(ds, ORG, T, ["p2"], "m");
    await updatePoolPlayer(ds, ORG, T, "p3", { category_id: "m" });
    await setPlayersCategory(ds, ORG, T, ["p1", "p2"], "s");
    await updatePoolPlayer(ds, ORG, T, "p1", { category_id: "s" });
    expect((await live()).undo).toBe(1);

    const before = await live();
    await setPlayersCategory(ds, ORG, T, ["p1", "p2"], "m");
    expect(await live()).toMatchObject({ undo: null, rev: before.rev + 1 });
    await expect(send({ type: "undo" })).rejects.toThrow(/nothing_to_undo/);
    // One at a time as well.
    await send({ type: "next", player_id: "p1" });
    expect((await live()).lot).toMatchObject({ category_id: "m" });
    await send({ type: "unsold" });
    expect((await live()).undo).toBe(2);
    await updatePoolPlayer(ds, ORG, T, "p1", { category_id: null });
    expect((await live()).undo).toBeNull();
  });

  it("is the organisers' to do, into a category the rules have", async () => {
    await ready(MARQUEE);
    await expect(
      setPlayersCategory(ds, "stranger", T, ["p1"], "m"),
    ).rejects.toThrow(/organisers/);
    await expect(
      setPlayersCategory(ds, ORG, T, ["p1"], "nope"),
    ).rejects.toThrow(/category/);
    expect(
      (await setPlayersCategory(ds, ORG, T, ["nobody"], "m")).updated,
    ).toBe(0);
  });
});
