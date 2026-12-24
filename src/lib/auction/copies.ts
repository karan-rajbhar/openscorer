/**
 * An auction keeps its own copy of each player's card (`auction_pool`), of
 * its teams and of the tournament's name (`auctions`). A player's old photo
 * is deleted, and a team is often named or gets its photo once the auction
 * is set up: the copies have to follow, or the auction shows initials and
 * old names. A sale is a record: it keeps the name of that moment.
 */

import type { DataSource } from "~/lib/firebase/datasource";
import { runScoringTransaction, type ScoringTx } from "~/lib/firebase/scoring/tx";
import type { TeamsRow } from "~/lib/firebase/types";
import { auctionOf, poolOf } from "./parse";
import { auctionRow, poolRow } from "./rows";
import { AUCTION_POOL, AUCTIONS, type AuctionDoc } from "./types";

/**
 * Puts the player's photo and name, as their profile has them, on their
 * auction cards. `was`: what the profile called them before. A card that says
 * something else was named by the organiser, and keeps that name.
 */
export async function refreshAuctionCards(
  ds: DataSource,
  userId: string,
  was: unknown,
): Promise<void> {
  const pools = await ds.query(AUCTION_POOL, [
    { field: "player_ids", op: "array-contains", value: userId },
  ]);
  for (const { id } of pools) {
    await runScoringTransaction({ ds }, async (t) => {
      // The profile is read in here too: of two changes at once, the later
      // one is what ends up on the card.
      const [pool, user] = await Promise.all([
        t.getById(AUCTION_POOL, id).then(poolOf),
        t.getById("users", userId),
      ]);
      if (!pool || !user) return;
      const url = typeof user.avatar_url === "string" ? user.avatar_url : null;
      const name = typeof user.full_name === "string" ? user.full_name : "";
      const nameOn = (card: string) => (card === was && name ? name : card);
      if (!pool.players.some((p) => p.id === userId && (p.avatar_url !== url || p.name !== nameOn(p.name)))) {
        return;
      }
      t.put(
        AUCTION_POOL,
        id,
        poolRow({
          ...pool,
          players: pool.players.map((p) =>
            p.id === userId ? { ...p, avatar_url: url, name: nameOn(p.name) } : p,
          ),
          version: pool.version + 1,
          updated_at: new Date().toISOString(),
        }),
      );
    });
  }
}

const putAuction = (t: ScoringTx, auction: AuctionDoc) =>
  t.put(AUCTIONS, auction.id, auctionRow({ ...auction, version: auction.version + 1, updated_at: new Date().toISOString() }));

/** What an auction copies of a team. */
export const AUCTION_TEAM_FIELDS = ["name", "short_name", "logo_url", "primary_color"] as const;

/** Puts the team's name, photo and colour, as the team has them, in the auctions it is in. */
export async function refreshAuctionTeam(
  ds: DataSource,
  teamId: string,
): Promise<void> {
  const registrations = await ds.query("tournament_registrations", [
    { field: "team_id", op: "==", value: teamId },
  ]);
  // An auction has its tournament's id.
  const ids = new Set(registrations.map((r) => String(r.tournament_id)));
  for (const id of ids) {
    await runScoringTransaction({ ds }, async (t) => {
      const [auction, team] = await Promise.all([
        t.getById(AUCTIONS, id).then(auctionOf),
        t.doc<TeamsRow>("teams", teamId),
      ]);
      const held = auction?.teams.find((x) => x.id === teamId);
      if (!auction || !held || !team) return;
      const now = {
        name: team.name,
        short_name: team.short_name ?? null,
        logo_url: team.logo_url ?? null,
        primary_color: team.primary_color ?? null,
      };
      if (AUCTION_TEAM_FIELDS.every((f) => held[f] === now[f])) return;
      putAuction(t, { ...auction, teams: auction.teams.map((x) => (x === held ? { ...x, ...now } : x)) });
    });
  }
}

/** Calls the tournament's auction as the tournament is called. */
export async function refreshAuctionName(ds: DataSource, tournamentId: string): Promise<void> {
  await runScoringTransaction({ ds }, async (t) => {
    const [auction, tournament] = await Promise.all([
      t.getById(AUCTIONS, tournamentId).then(auctionOf),
      t.getById("tournaments", tournamentId),
    ]);
    if (!auction || typeof tournament?.name !== "string" || auction.name === tournament.name) return;
    putAuction(t, { ...auction, name: tournament.name });
  });
}
