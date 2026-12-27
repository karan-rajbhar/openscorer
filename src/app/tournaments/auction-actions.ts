"use server";

import type { RulesChange } from "~/lib/auction/rules";
import { allowanceRefusal } from "~/lib/allowance";
import { revalidatePath } from "next/cache";
import {
  addPoolPlayers,
  approveRegistration,
  cancelOwnerInvite,
  confirmedTeams,
  createAuction,
  createPoolPlayer,
  createPoolPlayers,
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
  saveRules,
  setPlayersCategory,
  setRegistrationOpen,
  setTeams,
  syncSquads,
  unplacePlayer,
  updatePoolPlayer,
  type OwnerInviteStatus,
  type PendingOwner,
  type NewPlayersResult,
  type PoolAddResult,
  type PoolSource,
  type SquadSync,
} from "~/lib/auction/store";
import type { TradeInput } from "~/lib/auction/trade";
import { AuctionError, type AuctionRegistration } from "~/lib/auction/types";
import { notifySquadChanged } from "~/lib/firebase/live-sync";
import { searchPlayers } from "~/lib/firebase/search-players";
import { isTournamentOrganiser } from "~/lib/firebase/rpc/auth-helpers";
import type { AllowanceKind } from "~/lib/firebase/rpc/allowance";
import { createServerClient } from "~/lib/firebase/server";
import { serverDataSource } from "~/lib/firebase/server-ds";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { similarNamePlayer } from "~/lib/player-search";

/**
 * The organiser's side of a tournament's auction (`~/lib/auction/store`):
 * setting it up, the pool, owners, registrations, trades and copying the
 * squads to the teams. The bidding itself goes through the stable route
 * `POST /api/auction/command`, never through these: a screen left open
 * across a deploy must still be able to bid.
 */

type Result<T> = { data: T; error: null } | { data: null; error: string };

type Db = Awaited<ReturnType<typeof createServerClient>>;

/**
 * Runs `work` for the signed-in user. Setting the auction up, starting it
 * over and removing it (`tournamentId` given) also refresh the tournament's
 * page, which decides from the auction's status whether to offer its tab.
 * Nothing else does: the tab follows the auction's documents itself, and
 * re-rendering the page for every player added would cost its reads each
 * time.
 */
async function run<T>(
  tournamentId: string | null,
  work: (userId: string, db: Db) => Promise<T>,
): Promise<Result<T>> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { data: null, error: "You must be logged in" };
    const data = await work(user.id, db);
    if (tournamentId) revalidatePath(`/tournaments/${tournamentId}`);
    return { data, error: null };
  } catch (err) {
    if (err instanceof AuctionError) return { data: null, error: err.message };
    console.error("auction action failed:", err);
    return { data: null, error: "Something went wrong" };
  }
}

/** Takes from the account's allowance for today, or refuses. */
async function spend(db: Db, kind: AllowanceKind, count = 1) {
  const refusal = await allowanceRefusal(db, kind, count);
  if (refusal) throw new AuctionError(refusal);
}

/** Sets the auction up with default rules, or opens the one there is. */
export async function setUpAuction(id: string): Promise<Result<true>> {
  return run(id, async (userId, db) => {
    const {
      data: { user },
    } = await db.auth.getUser();
    await ensureUserProfile(db, user);
    await spend(db, "entry");
    await createAuction(serverDataSource(), userId, id);
    return true as const;
  });
}

/**
 * Takes the auction off the tournament again, before the start only. True
 * when it is gone, also when it was already. The phone app calls it too
 * (`api/app/actions.ts`).
 */
export async function removeAuction(id: string): Promise<Result<true>> {
  return run(id, async (userId) => {
    await discardAuction(serverDataSource(), userId, id);
    return true as const;
  });
}

export async function saveAuctionRules(
  id: string,
  /** Only what changes: it is laid over the rules as they are stored. */
  change: RulesChange,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await saveRules(serverDataSource(), userId, id, change);
    return true as const;
  });
}

/** The tournament's confirmed teams, for choosing who takes part. */
export async function getAuctionTeamChoices(
  id: string,
): Promise<
  Result<Array<{ id: string; name: string; short_name: string | null }>>
> {
  return run(null, async (userId) => {
    const ds = serverDataSource();
    if (!(await isTournamentOrganiser(ds, id, userId))) {
      throw new AuctionError("Only the tournament's organisers can see this");
    }
    return (await confirmedTeams(ds, id)).map(
      ({ id: teamId, name, short_name }) => ({ id: teamId, name, short_name }),
    );
  });
}

export async function setAuctionTeams(
  id: string,
  teamIds: string[],
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await setTeams(serverDataSource(), userId, id, teamIds);
    return true as const;
  });
}

export async function inviteAuctionOwner(
  id: string,
  teamId: string,
  email: string,
): Promise<Result<{ status: OwnerInviteStatus; name?: string | null }>> {
  return run(null, async (userId, db) => {
    await spend(db, "invite");
    return inviteOwner(serverDataSource(), userId, id, teamId, email);
  });
}

export async function removeAuctionOwner(
  id: string,
  teamId: string,
  ownerId: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await removeOwner(serverDataSource(), userId, id, teamId, ownerId);
    return true as const;
  });
}

export async function getPendingAuctionOwners(
  id: string,
): Promise<Result<PendingOwner[]>> {
  return run(null, (userId) => pendingOwners(serverDataSource(), userId, id));
}

export async function cancelAuctionOwnerInvite(
  id: string,
  inviteId: string,
  teamId: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await cancelOwnerInvite(serverDataSource(), userId, id, inviteId, teamId);
    return true as const;
  });
}

export async function addAuctionPlayers(
  id: string,
  playerIds: string[],
): Promise<Result<PoolAddResult>> {
  return run(null, (userId) =>
    addPoolPlayers(serverDataSource(), userId, id, playerIds),
  );
}

/**
 * Adds someone not on OpenScorer to the pool as a new player. `requestId`
 * is the dialog's id for this addition: sent twice, it is one player.
 */
export async function addNewAuctionPlayer(
  id: string,
  name: string,
  requestId: string,
): Promise<Result<PoolAddResult>> {
  return run(null, async (userId, db) => {
    await spend(db, "player");
    return createPoolPlayer(serverDataSource(), userId, id, name, requestId);
  });
}

/**
 * Adds several people not on OpenScorer from a pasted list of names. Each
 * is looked up the way every "add a player" box looks (the club's members
 * first, spelling variants included): a name that is or sounds like
 * someone found is held back for the organiser to decide singly.
 */
export async function addNewAuctionPlayers(
  id: string,
  names: string[],
): Promise<Result<NewPlayersResult>> {
  return run(null, async (userId, db) => {
    const { data: tournament } = await db
      .from("tournaments")
      .select("club_id")
      .eq("id", id)
      .maybeSingle();
    return createPoolPlayers(
      serverDataSource(),
      userId,
      id,
      names,
      async (name) => {
        const found = await searchPlayers(db, name, {
          clubId: tournament?.club_id ?? null,
          withTeams: false,
        });
        // Could not look is never "nobody of that name".
        if (!found.data) {
          throw new AuctionError("Could not check the names. Try again");
        }
        return similarNamePlayer(name, found.data.players)?.name ?? null;
      },
      (count) => spend(db, "player", count),
    );
  });
}

export async function removeAuctionPlayer(
  id: string,
  playerId: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await removePoolPlayer(serverDataSource(), userId, id, playerId);
    return true as const;
  });
}

export async function updateAuctionPlayer(
  id: string,
  playerId: string,
  change: { category_id?: string | null; base_price?: number | null },
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await updatePoolPlayer(serverDataSource(), userId, id, playerId, change);
    return true as const;
  });
}

/** Puts pool players in a category together, or in none (`null`). */
export async function setAuctionPlayersCategory(
  id: string,
  playerIds: string[],
  categoryId: string | null,
): Promise<
  Result<{
    updated: number;
    skipped: Array<{ id: string; name: string; reason: string }>;
  }>
> {
  return run(null, (userId) =>
    setPlayersCategory(serverDataSource(), userId, id, playerIds, categoryId),
  );
}

/** Takes every pool player's figures, photo and role from their profile again. */
export async function refreshAuctionFigures(
  id: string,
): Promise<Result<{ updated: number }>> {
  return run(null, (userId) =>
    refreshPoolFigures(serverDataSource(), userId, id),
  );
}

/** A player added as new turns out to be `playerId`: one player from now on. */
export async function mergeAuctionPlayer(
  id: string,
  newPlayerId: string,
  playerId: string,
): Promise<Result<{ name: string }>> {
  return run(null, (userId) =>
    mergePoolPlayer(serverDataSource(), userId, id, newPlayerId, playerId),
  );
}

/** People to put forward in one go: the club's members or a team's squad. */
export async function getAuctionPoolCandidates(
  id: string,
  source: PoolSource,
): Promise<Result<Array<{ id: string; name: string }>>> {
  return run(null, (userId) =>
    poolCandidates(serverDataSource(), userId, id, source),
  );
}

/** Before the start: puts a pool player in a team at a price. */
export async function placeAuctionPlayer(
  id: string,
  playerId: string,
  teamId: string,
  price: number,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await placePlayer(serverDataSource(), userId, id, playerId, teamId, price);
    return true as const;
  });
}

export async function unplaceAuctionPlayer(
  id: string,
  playerId: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await unplacePlayer(serverDataSource(), userId, id, playerId);
    return true as const;
  });
}

export async function recordAuctionTrade(
  id: string,
  trade: TradeInput,
  /** The same for every try of this trade. A page from before has none. */
  requestId?: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await recordTrade(serverDataSource(), userId, id, trade, requestId);
    return true as const;
  });
}

/** Copies the auction's squads to the teams' own squads. */
export async function copyAuctionSquads(
  id: string,
): Promise<Result<SquadSync>> {
  return run(null, async (userId, db) => {
    const sync = await syncSquads(serverDataSource(), userId, id);
    for (const teamId of sync.team_ids) {
      revalidatePath(`/teams/${teamId}`);
      await notifySquadChanged(db, { teamId });
    }
    return sync;
  });
}

/** Back to before the start; rules, teams and pool stay. */
export async function resetAuctionBidding(id: string): Promise<Result<true>> {
  return run(id, async (userId) => {
    await resetAuction(serverDataSource(), userId, id);
    return true as const;
  });
}

export async function setAuctionRegistrationOpen(
  id: string,
  open: boolean,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await setRegistrationOpen(serverDataSource(), userId, id, open);
    return true as const;
  });
}

export async function getAuctionRegistrations(
  id: string,
): Promise<Result<AuctionRegistration[]>> {
  return run(null, (userId) =>
    listRegistrations(serverDataSource(), userId, id),
  );
}

export async function approveAuctionRegistration(
  id: string,
  registrationId: string,
  choice: { player_id: string } | { create: true; name?: string },
): Promise<Result<PoolAddResult>> {
  return run(null, async (userId, db) => {
    if ("create" in choice) await spend(db, "player");
    return approveRegistration(
      serverDataSource(),
      userId,
      id,
      registrationId,
      choice,
    );
  });
}

export async function rejectAuctionRegistration(
  id: string,
  registrationId: string,
): Promise<Result<true>> {
  return run(null, async (userId) => {
    await rejectRegistration(serverDataSource(), userId, id, registrationId);
    return true as const;
  });
}
