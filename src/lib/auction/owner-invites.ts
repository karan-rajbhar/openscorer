/**
 * Team owners: the people who may bid for a team from their own phone.
 * They sign in with Google like everyone else. Someone not on OpenScorer
 * yet is named by email and gets a pending app invite, as scorers and
 * streamers do; `acceptInvitations` makes them an owner at first sign-in.
 *
 * Kept apart from `./store` so the sign-in path loads only this.
 */

import type { DataSource } from "~/lib/firebase/datasource";
import { runScoringTransaction } from "~/lib/firebase/scoring/tx";
import type { InvitationsRow, UsersRow } from "~/lib/firebase/types";
import { isHere } from "~/lib/former-player";
import { auctionOf } from "./parse";
import { auctionRow } from "./rows";
import { MAX_OWNERS } from "./rules";
import { AUCTIONS, AuctionError, type AuctionOwner } from "./types";

/** `invitations.auction_owner_keys`: one `auction|team` per pending team. */
export function ownerKey(auctionId: string, teamId: string): string {
  return `${auctionId}|${teamId}`;
}

/**
 * Makes `userId` an owner of the team (no-op when they are one, or the
 * team has left the auction). No permission check: callers check.
 */
export async function addOwner(
  ds: DataSource,
  auctionId: string,
  teamId: string,
  userId: string,
): Promise<"added" | "already" | "missing"> {
  const user = (await ds.getById(
    "users",
    userId,
  )) as unknown as UsersRow | null;
  if (!isHere(user)) return "missing";
  const now = new Date().toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const auction = auctionOf(await t.getById(AUCTIONS, auctionId));
    const team = auction?.teams.find((x) => x.id === teamId);
    if (!auction || !team) return "missing";
    if (team.owners.some((o) => o.id === userId)) return "already";
    if (team.owners.length >= MAX_OWNERS) {
      throw new AuctionError(`A team can have up to ${MAX_OWNERS} owners`);
    }
    const owner: AuctionOwner = { id: userId, name: user.full_name ?? null };
    t.put(
      AUCTIONS,
      auctionId,
      auctionRow({
        ...auction,
        teams: auction.teams.map((x) =>
          x.id === teamId ? { ...x, owners: [...x.owners, owner] } : x,
        ),
        version: auction.version + 1,
        updated_at: now,
      }),
    );
    return "added";
  });
}

/**
 * On first sign-in: makes `uid` an owner of every team their pending
 * invite names.
 */
export async function acceptOwnerInvite(
  ds: DataSource,
  invite: Pick<InvitationsRow, "auction_owner_keys">,
  uid: string,
): Promise<void> {
  for (const key of invite.auction_owner_keys ?? []) {
    const [auctionId, teamId] = key.split("|");
    if (!auctionId || !teamId) continue;
    try {
      await addOwner(ds, auctionId, teamId, uid);
    } catch (err) {
      // A team with its owners already must not keep the invitee from
      // signing in.
      if (!(err instanceof AuctionError)) throw err;
    }
  }
}
