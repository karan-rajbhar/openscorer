/**
 * Who says they are which player ("This is me", `player_claims`), and who
 * went into whom (`player_merges`); server only. The rules are in `claims.ts`
 * and `merge-player.ts`; this much is apart for the other ways a player
 * goes to somebody (`profiles.ts`).
 */

import type { ClaimState, NamedPlayer } from "~/lib/claims/types";
import { legacyHandleOf, parsePlayerRef } from "~/lib/player-ref";
import { stableId } from "~/lib/squad-player-id";
import type { DataSource, Doc } from "../datasource";
import type { DocReader } from "../scoring/tx";

/** One document per account and player. */
export const PLAYER_CLAIMS = "player_claims";
/** One per player who went, under the id they had. */
export const PLAYER_MERGES = "player_merges";

/** The refusal when somebody else has the player already. */
export const PLAYER_GONE = "player_gone";

/** Taken back, it is deleted; after a "no" it stays, so nobody is asked twice. */
export interface ClaimDoc {
  player_id: string;
  user_id: string;
  /** As they were when it was asked for; the figures as they were when it began to move. */
  player: NamedPlayer;
  state: ClaimState;
  /** How many of their matches have moved. */
  moved: number;
  how: "asked" | "link";
  /** Whose yes there is, by team. */
  said: Record<string, string>;
  /** The teams that have to say yes. */
  team_ids: string[];
  /** Everybody who may answer and has not: what Home looks for. */
  asks: string[];
  /** The matches whose end it waits for. */
  waits_for: string[];
  /** Who said no, and when: kept when a link made after it asks again. */
  no?: { by: string; at: string };
  asked_at: string;
  updated_at: string;
}

export type Claim = ClaimDoc & { id: string };

/** The same however often it is asked for. */
export const claimIdOf = (playerId: string, userId: string) =>
  stableId("player-claim", playerId, userId);

export const isOver = ({ state }: ClaimDoc) => state === "done" || state === "refused";

export const claimsOn = async (ds: DataSource, playerId: string) =>
  (await ds.query(PLAYER_CLAIMS, [
    { field: "player_id", op: "==", value: playerId },
  ])) as (Doc & Claim)[];

/**
 * What is kept of a merge. Nobody can take one apart again yet, and without
 * this nobody ever could. It is also where a link to the player who went
 * leads (`becameWhom`).
 */
export interface PlayerMerge {
  /** Who they are now, should that one have become somebody in turn. */
  to: string;
  /** The handle they had, which links to them are made of. */
  username: string | null;
  /**
   * By a captain's hand; "This is me", asked for or with their own link; or
   * they signed in for the first time, `invited` by email.
   */
  how: "hand" | "asked" | "link" | "invited";
  /** Whose yes it was. */
  by: string[];
  /**
   * The one who stays is another team's (`whose-player.ts`): a guest in the
   * squads of the one who goes. Settled before anything moves, as the matches
   * that come along would say otherwise.
   */
  guest?: true;
  begun_at: string;
  /** Null until everything has moved. */
  done_at: string | null;
  /** The matches that have moved. */
  matches: string[];
  /** The squad rows as they were; null until the last match has moved. */
  squads: Doc[] | null;
  /** The profile as it was. */
  profile: Doc;
}

/** Whoever goes, as that record keeps them: nothing can be looked up inside `profile`. */
export const profileKept = (profile: Doc): Pick<PlayerMerge, "username" | "profile"> => ({
  username: (profile.username ?? null) as string | null,
  profile,
});

export const mergeOf = async (db: Pick<DocReader, "getById">, from: string) =>
  (await db.getById(PLAYER_MERGES, from)) as unknown as PlayerMerge | null;

/**
 * Whom a player has become: in this match once it has moved, and everywhere
 * once the last of them has. Null before that.
 */
export const movedTo = (merge: PlayerMerge | null, matchId?: string | null): string | null =>
  merge && (merge.squads || (matchId && merge.matches.includes(matchId))) ? merge.to : null;

/**
 * Which of these players are somebody else by now, and who (`movedTo`): for
 * what a phone sends that has not heard of it.
 */
export async function playersNow(
  ds: DataSource,
  userIds: string[],
  matchId?: string | null,
): Promise<Record<string, string>> {
  const merges = (await ds.getByIds(PLAYER_MERGES, userIds)) as unknown as (PlayerMerge & Doc)[];
  return Object.fromEntries(
    merges.flatMap((m) => {
      const to = movedTo(m, matchId);
      return to ? [[m.id, to]] : [];
    }),
  );
}

/**
 * Whom the player of an old link (`/players/{id}`, `/players/@handle`) has
 * become; null while they are still there, and for who never was.
 */
export async function becameWhom(ds: DataSource, link: string): Promise<string | null> {
  const ref = parsePlayerRef(link);
  if (!ref) return null;
  let merge = ref.kind === "id" ? await mergeOf(ds, ref.id) : null;
  const handle = ref.kind === "handle" ? ref.handle : legacyHandleOf(ref);
  if (!merge && handle) {
    const had = (await ds.query(PLAYER_MERGES, [
      { field: "username", op: "==", value: handle },
    ])) as unknown as PlayerMerge[];
    // Once they had gone it was free for another: the last who had it.
    merge = had.sort((a, b) => a.begun_at.localeCompare(b.begun_at)).at(-1) ?? null;
  }
  return movedTo(merge);
}

/** Whether some of it has moved: from then on it can only be finished. */
export const underWay = (merge: PlayerMerge) =>
  merge.matches.length > 0 || merge.squads !== null;

/**
 * Who has the player already: some of it is theirs (`moved`), or they were
 * told yes ("This is me") and wait for a match to end.
 */
export async function holderOf(
  db: Pick<DocReader, "getById">,
  from: string,
): Promise<{ to: string; moved: boolean } | null> {
  const merge = await mergeOf(db, from);
  if (!merge) return null;
  if (underWay(merge)) return { to: merge.to, moved: true };
  const claim = (await db.getById(
    PLAYER_CLAIMS,
    claimIdOf(from, merge.to),
  )) as unknown as ClaimDoc | null;
  return claim?.state === "waits" || claim?.state === "moving"
    ? { to: merge.to, moved: false }
    : null;
}

/**
 * One wins: `to` has the player now, so whoever else said it was them hears
 * no. `done`: all of it has moved. `to` null: the player is gone and nobody
 * has them (a duplicate was tidied up), so nobody was told no either: what
 * they asked for is gone, and they are offered the one that is left.
 */
export async function closeClaims(
  ds: DataSource,
  playerId: string,
  to: string | null,
  { done }: { done: boolean },
): Promise<void> {
  for (const claim of await claimsOn(ds, playerId)) {
    const theirs = claim.user_id === to;
    if (isOver(claim) || (theirs && !done)) continue;
    if (to === null) {
      await ds.delete(PLAYER_CLAIMS, claim.id);
      continue;
    }
    await ds.update(PLAYER_CLAIMS, claim.id, {
      state: theirs ? "done" : "refused",
      ...(theirs ? { moved: claim.player.matches } : {}),
      asks: [],
      waits_for: [],
      updated_at: new Date().toISOString(),
    });
  }
}
