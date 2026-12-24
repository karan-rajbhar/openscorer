/**
 * "This is me": somebody with an account takes over the player a scorer once
 * added by name, with every match that player has. The rules; the refusals are
 * keys here and sentences in the actions (`~/app/players/claims`).
 *
 * Each team whose squad has the player says yes (in no squad: each team they
 * played for), by somebody who runs it. The claimer's own teams have said so
 * already, and with the player's own link the one who made it has. All of that
 * is looked at again when it is answered and before anything moves. Then the
 * player is settled on one person in one transaction (`giveTo`) and moved by
 * the merge's own machinery (`moveSome`).
 *
 * While one of their teams is playing nothing moves: a scorer's phone without
 * a signal keeps balls that name the player by the old id, and those would be
 * refused, with every ball after them (AGENTS.md). It goes on when the match
 * ends (`claimsAfterMatch`), and whenever the app of either side asks. Until
 * then it can be taken back, so whoever else asked for that player is not told
 * no yet; only nobody is asked about them.
 */

import { createHash, randomBytes } from "node:crypto";
import { readBlocks } from "~/lib/blocks/store";
import type {
  ClaimToAnswer,
  MyClaim,
  NamedPlayer,
  NamedTeam,
  OpenedLink,
} from "~/lib/claims/types";
import { isHere } from "~/lib/former-player";
import { nameSoundKey } from "~/lib/player-search";
import type { DataSource, Doc } from "../datasource";
import {
  MIN_SOUND_WORD,
  NAME_EXTRAS,
  normalizeText,
  searchKey,
  soundKey,
  soundToken,
} from "../derive.mjs";
import { liveMatchesOf, type LiveStateLastChange } from "../live-state";
import { DbQueryError } from "../query-builder";
import { PLAYER_MATCHES_COLLECTION } from "../scorecard";
import { runScoringTransaction, type DocReader, type ScoringTx } from "../scoring/tx";
import { CAREER_COLLECTION } from "../stats.mjs";
import type { ClubMembershipsRow, TeamsRow } from "../types";
import { CLUB_ADMIN_ROLES, leadsTeam, membershipRunsClub } from "../who-may";
import { BLOCKED_MESSAGE, spendAllowance } from "./allowance";
import { isClubAdmin } from "./auth-helpers";
import {
  claimIdOf,
  closeClaims,
  holderOf,
  isOver,
  mergeOf,
  PLAYER_CLAIMS,
  PLAYER_GONE,
  underWay,
  type Claim,
  type ClaimDoc,
} from "./claim-docs";
import {
  giveTo,
  moveSome,
  recordedMatches,
  withoutAccount,
} from "./merge-player";
import { squadTeamsOf, teamsPlayedFor } from "./profiles";
import type { ScoringContext } from "./scoring";

export type ClaimContext = ScoringContext & {
  isBlocked?: (uid: string) => Promise<boolean>;
};

const DAY = 24 * 60 * 60 * 1000;
/** Waiting for an answer at once, per person. */
export const MAX_OPEN = 5;
/** How long one that is over is still told. */
const OVER_SHOWN = 14 * DAY;
/** Without a ball for so long, an unfinished match holds nobody up. */
const FORGOTTEN = 2 * DAY;
const FORGOTTEN_OVER_DAYS = 14 * DAY;

const refusal = (key: string) => new DbQueryError(key, "22000");
const notTheirs = () => new DbQueryError("not_authorized", "42501");
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function signedIn(ctx: ClaimContext): string {
  if (!ctx.uid) throw new DbQueryError("Authentication required", "42501");
  return ctx.uid;
}

/** For what changes something: a session lasts two weeks beyond a block. */
async function notBlocked(ctx: ClaimContext): Promise<string> {
  const uid = signedIn(ctx);
  if (await ctx.isBlocked?.(uid)) throw new DbQueryError("account_blocked", "42501");
  return uid;
}

async function spend(ctx: ClaimContext, uid: string, kind: "claim" | "invite") {
  const refused = await spendAllowance({ ...ctx, db: ctx.db ?? null }, uid, kind);
  if (!refused) return;
  throw new DbQueryError(refused === BLOCKED_MESSAGE ? "account_blocked" : `${kind}_limit`, "42501");
}

const claimAt = async (ds: DataSource, id: string) =>
  (await ds.getById(PLAYER_CLAIMS, id)) as (Doc & Claim) | null;

// ---------------------------------------------------------------------------
// Teams, and who runs them
// ---------------------------------------------------------------------------

const named = (team: Doc): NamedTeam => ({ id: team.id, name: String(team.name ?? "") });

/**
 * The teams that say who a player is: those whose squads have them, else those
 * they played for (`known`, when that was worked out before). A team that is
 * gone has no say.
 */
async function teamsOf(ds: DataSource, playerId: string, known?: string[]): Promise<Doc[]> {
  const squads = await ds.getByIds("teams", await squadTeamsOf(ds, playerId));
  if (squads.length) return squads;
  return ds.getByIds("teams", known ?? (await teamsPlayedFor(ds, playerId)));
}

const runs = async (ds: DataSource, team: Doc, uid: string) =>
  leadsTeam(team as unknown as TeamsRow, uid) ||
  isClubAdmin(ds, (team as unknown as TeamsRow).club_id, uid);

async function runBy(ds: DataSource, teams: Doc[], uid: string): Promise<Doc[]> {
  const does = await Promise.all(teams.map((team) => runs(ds, team, uid)));
  return teams.filter((_, i) => does[i]);
}

/** A team that has yet to say yes, and who can say it. */
export interface Waiting {
  team: NamedTeam;
  people: { id: string; name: string }[];
}

/** Who can say yes for each team: they run it, have an account, and are not the claimer. */
const whoCanAnswer = (ds: DataSource, teams: Doc[], claimer: string): Promise<Waiting[]> =>
  Promise.all(
    teams.map(async (team) => {
      const { captain_id, vice_captain_id, created_by, club_id } = team as unknown as TeamsRow;
      const [club, members] = club_id
        ? await Promise.all([
            ds.getById("clubs", club_id),
            ds.query("club_memberships", [
              { field: "club_id", op: "==", value: club_id },
              { field: "role", op: "in", value: CLUB_ADMIN_ROLES },
            ]),
          ])
        : [null, []];
      const ids = new Set(
        [
          captain_id,
          vice_captain_id,
          created_by,
          club?.owner_id,
          ...(members as unknown as ClubMembershipsRow[]).filter(membershipRunsClub).map((m) => m.user_id),
        ].filter((id): id is string => typeof id === "string" && id !== claimer),
      );
      const users = new Map((await ds.getByIds("users", [...ids])).map((u) => [u.id, u]));
      const people = [...ids].flatMap((id) => {
        const user = users.get(id);
        return isHere(user) && user.is_placeholder !== true ? [{ id, name: nameOf(user) }] : [];
      });
      return { team: named(team), people };
    }),
  );

const idsOf = (waiting: Waiting[]) => [...new Set(waiting.flatMap((w) => w.people.map((p) => p.id)))];

// ---------------------------------------------------------------------------
// What is told of a player
// ---------------------------------------------------------------------------

const TEAMS_TOLD = 3;
const count = (value: unknown) => (typeof value === "number" ? value : 0);
const NO_NAME = "Player";
const nameOf = (user: Doc | null | undefined) => String(user?.full_name ?? "") || NO_NAME;
const photoOf = (user: Doc) => (typeof user.avatar_url === "string" && user.avatar_url) || null;

const careersOf = async (ds: DataSource, ids: string[]) =>
  new Map((await ds.getByIds(CAREER_COLLECTION, ids)).map((c) => [c.id, c]));

const figures = (career: Doc | undefined) => ({
  matches: count(career?.total_matches),
  runs: count(career?.total_runs),
  wickets: count(career?.total_wickets),
});

/** At most eight reads each, for a regular of forty day-teams as well. */
const about = (ds: DataSource, players: Doc[], careers: Map<string, Doc>): Promise<NamedPlayer[]> =>
  Promise.all(
    players.map(async (player) => {
      const did = figures(careers.get(player.id));
      const theirs = [{ field: "user_id", op: "==" as const, value: player.id }];
      const [rows, [last]] = await Promise.all([
        ds.query("team_players", theirs, { limit: TEAMS_TOLD }),
        did.matches
          ? ds.query(PLAYER_MATCHES_COLLECTION, theirs, {
              orderBy: [{ field: "match_date", direction: "desc" }],
              limit: 1,
            })
          : [],
      ]);
      const ids = rows.length
        ? rows.map((r) => String(r.team_id))
        : last
          ? await teamsPlayedFor(ds, player.id, [last])
          : [];
      const more = rows.length === TEAMS_TOLD ? await ds.count("team_players", theirs) : 0;
      return {
        id: player.id,
        name: nameOf(player),
        photo: photoOf(player),
        teams: (await ds.getByIds("teams", ids)).map(named),
        moreTeams: Math.max(0, more - TEAMS_TOLD),
        ...did,
        lastPlayed: typeof last?.match_date === "string" ? last.match_date : null,
      };
    }),
  );

const aboutOne = async (ds: DataSource, player: Doc): Promise<NamedPlayer> =>
  (await about(ds, [player], await careersOf(ds, [player.id])))[0]!;

/** For whoever gives them away: which of these teams they run by name, as that goes along. */
async function withLeads(ds: DataSource, player: NamedPlayer, teams: Doc[]): Promise<NamedPlayer> {
  const leads = (await runBy(ds, teams, player.id)).map((team) => named(team).name);
  return leads.length ? { ...player, leads } : player;
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/** Without the ending people leave off or add: Edvin and Edvine, Amit and Amith. */
const stem = (word: string) => (word.length > MIN_SOUND_WORD ? word.replace(/[aeh]$/, "") : word);

/** The words of a name as they sound; no shirt numbers. */
const wordsOf = (name: string) =>
  nameSoundKey(name).split(" ").filter((w) => w && !/^\d+$/.test(w)).map(stem);

const isInitialOf = (a: string, b: string) => (a.length === 1 || b.length === 1) && a[0] === b[0];

/** Whether two names have a word in common, as it sounds. */
const soundAlike = (a: string, b: string) => {
  const words = wordsOf(b);
  return wordsOf(a).some((w) => w.length > 1 && words.includes(w));
};

/**
 * Whether two names can be one person's: every word of the shorter is in the
 * longer, if only by its first letter ("edvin", "Edvin N" and "Edvin
 * Norling", but not "Edvin Brandt").
 */
const canBeOne = (a: string, b: string) => {
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.length - y.length) as [string[], string[]];
  return soundAlike(a, b) && short.every((w) => long.some((l) => l === w || isInitialOf(w, l)));
};

/** Whether an account can be that player by its name. Without one it is called "Player", and fits nobody. */
const fits = (account: Doc | null, player: Doc) =>
  nameOf(account) !== NO_NAME && canBeOne(nameOf(account), nameOf(player));

/** What to look for: the whole name, the first name as it sounds, and how that begins. */
function searchedFor(name: string): string[] {
  const words = normalizeText(name).split(" ").filter((w) => w && !NAME_EXTRAS.has(w));
  const first = words.find((w) => w.length >= MIN_SOUND_WORD) ?? words[0];
  if (!first) return [];
  const keys = [searchKey(name), soundToken(soundKey(first)), searchKey(stem(first))];
  return [...new Set(keys.filter((key) => key !== null))];
}

/** Told at once. */
const TOLD = 8;
/** Read per search key: a first name can have hundreds. */
const LOOKED_AT = 25;

/**
 * The players without an account who are called like the one asking, those
 * with matches first. Not whom they cannot be: somebody they played with, or
 * were told they are not; nor whom they asked for already.
 */
export async function findMyself(ctx: ClaimContext): Promise<NamedPlayer[]> {
  const uid = signedIn(ctx);
  const { ds } = ctx;
  const name = nameOf(await ds.getById("users", uid));
  // Without a name one is called "Player", as are players 1 to 11 of some teams.
  if (name === NO_NAME) return [];
  const found = new Map<string, Doc>();
  await Promise.all(
    searchedFor(name).map(async (key) => {
      const rows = await ds.query(
        "users",
        [
          { field: "search_prefixes", op: "array-contains", value: key },
          { field: "is_placeholder", op: "==", value: true },
        ],
        { limit: LOOKED_AT },
      );
      for (const row of rows) if (canBeOne(name, nameOf(row))) found.set(row.id, row);
    }),
  );
  if (!found.size) return [];
  const [careers, claims, played] = await Promise.all([
    careersOf(ds, [...found.keys()]),
    ds.query(PLAYER_CLAIMS, [{ field: "user_id", op: "==", value: uid }]),
    ds.query(PLAYER_MATCHES_COLLECTION, [{ field: "user_id", op: "==", value: uid }], {
      orderBy: [{ field: "match_date", direction: "desc" }],
      limit: 30,
    }),
  ]);
  for (const claim of claims) found.delete(String(claim.player_id));
  const key = nameSoundKey(name);
  const rank = (p: Doc) => {
    const { matches } = figures(careers.get(p.id));
    return (matches ? 1e6 : 0) + (nameSoundKey(nameOf(p)) === key ? 1e5 : 0) + matches;
  };
  const best = [...found.values()].sort((a, b) => rank(b) - rank(a)).slice(0, 2 * TOLD);
  const apart = await Promise.all(
    best.map(
      async (p) =>
        !played.length ||
        !careers.has(p.id) ||
        !(
          await ds.query(
            PLAYER_MATCHES_COLLECTION,
            [
              { field: "user_id", op: "==", value: p.id },
              { field: "match_id", op: "in", value: played.map((r) => r.match_id) },
            ],
            { limit: 1 },
          )
        ).length,
    ),
  );
  const players = await about(ds, best.filter((_, i) => apart[i]).slice(0, TOLD), careers);
  // Without a team there is nobody to ask.
  return players.filter((p) => p.teams.length);
}

/** The players without an account in a squad, by name. For anybody who has the link. */
export async function playersWithoutAccount(ds: DataSource, teamId: string): Promise<NamedPlayer[] | null> {
  const team = await ds.getById("teams", teamId);
  if (!team) return null;
  const roster = (team as unknown as TeamsRow).roster ?? [];
  const users = await ds.getByIds("users", roster.map((r) => String(r.user_id)));
  const players = users.filter((u) => u.is_placeholder === true);
  const careers = await careersOf(ds, players.map((p) => p.id));
  return players
    .map((p) => ({
      id: p.id,
      name: nameOf(p),
      photo: photoOf(p),
      teams: [named(team)],
      moreTeams: 0,
      ...figures(careers.get(p.id)),
      lastPlayed: null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// How a claim stands, and taking it further
// ---------------------------------------------------------------------------

/** A claim, who has yet to answer it, and what came of it just now: nothing (`why`), or all of it. */
interface Stand {
  claim: Claim;
  waiting: Waiting[];
  why?: string;
  finished?: true;
}

/** For the actions: what is told, and what they have to see to. */
export interface ClaimOutcome {
  claim: MyClaim;
  /** The account that claims. */
  to: string;
  teams: string[];
  /** Who is asked for the first time, by team: who runs two of them is in both. */
  ask: Waiting[];
  /** The last of it moved just now. `done` alone is told however often somebody looks. */
  finished: boolean;
}

const told = ({ claim, waiting }: Stand): MyClaim => ({
  id: claim.id,
  player: claim.player,
  state: claim.state,
  moved: claim.moved,
  askedAt: claim.asked_at,
  waitingFor: waiting.map(({ team, people }) => ({ team, people: people.map((p) => p.name) })),
});

const outcome = (stand: Stand, ask: Waiting[] = []): ClaimOutcome => ({
  claim: told(stand),
  to: stand.claim.user_id,
  teams: stand.claim.team_ids,
  ask,
  finished: stand.finished === true,
});

/** Writes what has come of a claim, unless it is over by now or was taken back. Null: leave it. */
const settle = (
  ctx: ClaimContext,
  id: string,
  change: (now: ClaimDoc) => Partial<ClaimDoc> | null,
  along?: (t: ScoringTx) => Promise<void>,
): Promise<Claim> =>
  runScoringTransaction(ctx, async (t) => {
    const now = await t.doc<ClaimDoc>(PLAYER_CLAIMS, id);
    if (!now) throw refusal("claim_taken_back");
    const next = isOver(now) ? null : change(now);
    if (!next) return now;
    await along?.(t);
    const changed = { ...next, updated_at: new Date().toISOString() };
    t.patch(PLAYER_CLAIMS, id, changed);
    return { ...now, ...changed };
  });

const refuse = async (ctx: ClaimContext, id: string, why: string): Promise<Stand> => ({
  claim: await settle(ctx, id, () => ({ state: "refused", asks: [], waits_for: [] })),
  waiting: [],
  why,
});

/**
 * The teams that say who the player is, those without the yes of somebody who
 * (still) runs them, and whose yes there is. The claimer's own counts for a
 * team they have come to run since.
 */
async function answersTo(
  ds: DataSource,
  claim: ClaimDoc,
): Promise<{ teams: Doc[]; missing: Doc[]; by: string[] }> {
  const teams = await teamsOf(ds, claim.player_id, claim.team_ids);
  const yes = await Promise.all(
    teams.map(async (team) => {
      for (const who of new Set([claim.said[team.id], claim.user_id])) {
        if (who && (await runs(ds, team, who))) return who;
      }
      return null;
    }),
  );
  return {
    teams,
    missing: teams.filter((_, i) => !yes[i]),
    by: [...new Set(yes.filter((who) => who !== null))],
  };
}

/** Somebody has yet to answer: keeps who that is, as teams and those who run them change. */
async function stillAsked(ctx: ClaimContext, claim: Claim, teams: Doc[], missing: Doc[]): Promise<Stand> {
  const waiting = await whoCanAnswer(ctx.ds, missing, claim.user_id);
  const asks = idsOf(waiting);
  const team_ids = teams.map((t) => t.id);
  const gone = missing.filter((t) => claim.said[t.id]).map((t) => t.id);
  if (
    claim.state === "asked" &&
    !gone.length &&
    String([...asks].sort()) === String([...claim.asks].sort()) &&
    String([...team_ids].sort()) === String([...claim.team_ids].sort())
  ) {
    return { claim, waiting };
  }
  const now = await settle(ctx, claim.id, ({ said, updated_at }) =>
    // Somebody answered meanwhile: theirs is the later word.
    updated_at !== claim.updated_at
      ? null
      : {
          state: "asked",
          asks,
          team_ids,
          waits_for: [],
          said: Object.fromEntries(Object.entries(said).filter(([team]) => !gone.includes(team))),
        },
  );
  return { claim: now, waiting: now.state === "asked" ? waiting : [] };
}

/** Of these matches, those that are on: one left unfinished days ago is not. */
async function beingPlayed(ds: DataSource, matches: Doc[]): Promise<string[]> {
  const live = matches.filter((m) => m.status === "live");
  if (!live.length) return [];
  const states = new Map(
    (await ds.getByIds("live_state", live.map((m) => m.id))).map((s) => [s.id, s]),
  );
  return live
    .filter((m) => {
      const state = states.get(m.id);
      // Its last ball, not the last write: a squad that changes writes to a forgotten one too.
      const ball = (state?.last_change as LiveStateLastChange | null | undefined)?.at;
      const at = ball ?? m.actual_start_time ?? state?.updated_at ?? m.updated_at ?? m.created_at;
      return Date.now() - Date.parse(String(at)) < (count(m.days) > 1 ? FORGOTTEN_OVER_DAYS : FORGOTTEN);
    })
    .map((m) => m.id);
}

/** How many matches both played in. An innings in play has no records yet, so `live` ones are read. */
async function playedBoth(
  ds: DataSource,
  playerId: string,
  uid: string,
  live: Doc[],
  recorded?: string[],
): Promise<number> {
  const theirs = await recordedMatches(ds, uid);
  const both = new Set(
    theirs.length
      ? (recorded ?? (await recordedMatches(ds, playerId))).filter((id) => theirs.includes(id))
      : [],
  );
  const ids = live.map((m) => m.id).slice(0, 30);
  const innings = ids.length
    ? await ds.query("innings", [{ field: "match_id", op: "in", value: ids }])
    : [];
  for (const id of ids) {
    const text = JSON.stringify(innings.filter((i) => i.match_id === id));
    if ([playerId, uid].every((who) => text.includes(JSON.stringify(who)))) both.add(id);
  }
  return both.size;
}

/** The player went to somebody else, has an account by now, or is no more. */
const NO_LONGER_THERE = [PLAYER_GONE, "player_not_found", "player_has_account"];

/** Somebody else has a yes for the player and waits for a match: one at a time. */
const YES_TO_ANOTHER = "yes_to_another";

/**
 * Takes a claim as far as it goes now: after a yes, when a match ends, and
 * whenever either side's app asks. Until the first match has moved everything
 * it rests on is looked at again; from then on it can only be finished.
 */
async function goOn(ctx: ClaimContext, claim: Claim): Promise<Stand> {
  const { ds } = ctx;
  const { id, player_id: from, user_id: to } = claim;
  if (isOver(claim)) return { claim, waiting: [] };
  // Asked for every time somebody looks, so it is quick about it.
  if (
    claim.state === "waits" &&
    (await beingPlayed(ds, await ds.getByIds("matches", claim.waits_for))).length
  ) {
    return { claim, waiting: [] };
  }

  const merge = await mergeOf(ds, from);
  const begun = merge?.to === to && underWay(merge);
  const { teams, missing, by } = await answersTo(ds, claim);
  if (!begun && missing.length) return stillAsked(ctx, claim, teams, missing);

  // One that has moved is nothing to wait for.
  const live = (await liveMatchesOf(ds, teams.map((t) => t.id))).filter(
    (m) => !begun || !merge.matches.includes(m.id),
  );
  // Once the squads are moving there is no more waiting: they are in both.
  const on = begun && merge.squads ? [] : await beingPlayed(ds, live);
  const recorded = await recordedMatches(ds, from);
  if (!begun) {
    if (!teams.length) return refuse(ctx, id, "no_team_to_ask");
    const both = await playedBoth(ds, from, to, live, recorded);
    if (both) return refuse(ctx, id, `they_played_together: ${both}`);
    if (await ctx.isBlocked?.(to)) return refuse(ctx, id, "claimer_blocked");
  }
  // They may have played on since the question: both are told what moves.
  const did = begun || on.length ? null : figures((await careersOf(ds, [from])).get(from));
  try {
    const now = await settle(
      ctx,
      id,
      ({ state, player }) => ({
        state: on.length ? "waits" : "moving",
        waits_for: on,
        asks: [],
        // (Not when another phone has begun: some of it may have moved by then.)
        ...(did && state !== "moving" && { player: { ...player, ...did } }),
      }),
      (t) => giveTo(t, { from, to, how: claim.how, by }),
    );
    if (isOver(now) || on.length) return { claim: now, waiting: [] };
    // Not sooner: a yes that waits can still be taken back.
    if (!begun) await closeClaims(ds, from, to, { done: false });
    const { remaining, done } = await moveSome(ctx, from, to, { live, recorded });
    if (done) return { claim: (await claimAt(ds, id)) ?? now, waiting: [], finished: true };
    const moved = Math.max(0, now.player.matches - remaining);
    return { claim: await settle(ctx, id, () => ({ state: "moving", moved })), waiting: [] };
  } catch (err) {
    const gone = err instanceof DbQueryError && NO_LONGER_THERE.includes(err.message);
    if (!gone) throw err;
    const holder = await holderOf(ds, from);
    if (holder && !holder.moved) {
      // Both got a yes at the same moment, and the other one waits for a match.
      // This yes counts for nothing: they are asked about again if that one is taken back.
      const own = await runBy(ds, teams, to);
      const others = teams.filter((team) => !own.includes(team));
      return { ...(await stillAsked(ctx, claim, teams, others)), why: YES_TO_ANOTHER };
    }
    // Somebody else was quicker, or a captain's hand overruled it.
    return refuse(ctx, id, PLAYER_GONE);
  }
}

// ---------------------------------------------------------------------------
// The one who claims
// ---------------------------------------------------------------------------

/** What both ways to claim ask first. */
async function claimable(ctx: ClaimContext, uid: string, player: Doc, teams: Doc[]) {
  const { ds } = ctx;
  const holder = await holderOf(ds, player.id);
  if (holder && holder.to !== uid) throw refusal(PLAYER_GONE);
  if (!teams.length) throw refusal("no_team_to_ask");
  const live = await liveMatchesOf(ds, teams.map((t) => t.id));
  const both = await playedBoth(ds, player.id, uid, live);
  if (both) throw refusal(`players_played_together: ${both} ${nameOf(player)}`);
}

const newClaim = (player: NamedPlayer, uid: string, teams: Doc[]): ClaimDoc => {
  const now = new Date().toISOString();
  return {
    player_id: player.id,
    user_id: uid,
    player,
    state: "asked",
    moved: 0,
    how: "asked",
    said: {},
    team_ids: teams.map((t) => t.id),
    asks: [],
    waits_for: [],
    asked_at: now,
    updated_at: now,
  };
};

/** A "no" is for good, except that a link made after it asks once more: then the claim counts as if it were not there. */
const unlessLinkIsNewer = <T extends ClaimDoc>(claim: T | null, link?: LinkDoc): T | null =>
  claim?.state === "refused" && link && link.made_at > claim.updated_at ? null : claim;

/** "That's me." Asked again, the same claim answers; after a "no" there is no asking again. */
export const claimPlayer = async (ctx: ClaimContext, playerId: string): Promise<ClaimOutcome> =>
  claimAs(ctx, await notBlocked(ctx), playerId);

/** Refuses one more than may be open at once. */
async function roomForOneMore(db: Pick<DocReader, "query">, uid: string): Promise<void> {
  const mine = (await db.query(PLAYER_CLAIMS, [{ field: "user_id", op: "==", value: uid }])) as (Doc & Claim)[];
  if (mine.filter((c) => !isOver(c)).length >= MAX_OPEN) throw refusal("too_many_open");
}

/** `link`: the one that has become a question (`takePlayerLink`). */
async function claimAs(
  ctx: ClaimContext,
  uid: string,
  playerId: string,
  link?: LinkDoc,
): Promise<ClaimOutcome> {
  const { ds } = ctx;
  const id = claimIdOf(playerId, uid);
  const before = unlessLinkIsNewer(await claimAt(ds, id), link);
  if (before?.state === "refused") throw refusal("said_no_before");
  if (before) return outcome(await goOn(ctx, before));

  const player = (await withoutAccount(ds, playerId)) as unknown as Doc;
  const teams = await teamsOf(ds, playerId);
  await claimable(ctx, uid, player, teams);
  const own = await runBy(ds, teams, uid);
  const waiting = await whoCanAnswer(ds, teams.filter((t) => !own.includes(t)), uid);
  if (waiting.length) {
    // Before one of the day's ten is spent.
    await roomForOneMore(ds, uid);
    await spend(ctx, uid, "claim");
  }
  const next: ClaimDoc = {
    ...newClaim(await aboutOne(ds, player), uid, teams),
    said: Object.fromEntries(own.map((t) => [t.id, uid])),
    asks: idsOf(waiting),
  };
  const { claim, isNew } = await runScoringTransaction(ctx, async (t) => {
    const last = await t.doc<ClaimDoc>(PLAYER_CLAIMS, id);
    const there = unlessLinkIsNewer(last, link);
    // Tapped twice: one claim.
    if (there) return { claim: there, isNew: false };
    // Sent together, none of them saw the others above.
    if (waiting.length) await roomForOneMore(t, uid);
    const asked = { ...next, ...(last?.no && { no: last.no }) };
    t.put(PLAYER_CLAIMS, id, asked);
    return { claim: { ...asked, id }, isNew: true };
  });
  return waiting.length
    ? outcome({ claim, waiting }, isNew ? waiting : [])
    : outcome(await goOn(ctx, claim));
}

/** Before it moves. Gone or refused already is as good. A "no" from before the question still stands. */
export async function withdrawClaim(ctx: ClaimContext, claimId: string): Promise<void> {
  const uid = signedIn(ctx);
  await runScoringTransaction(ctx, async (t) => {
    const claim = await t.doc<ClaimDoc>(PLAYER_CLAIMS, claimId);
    if (!claim || claim.state === "refused") return;
    if (claim.user_id !== uid) throw notTheirs();
    const holder = await holderOf(t, claim.player_id);
    // Done too: their phone may not have heard of the yes yet.
    if (claim.state === "moving" || (holder?.to === uid && holder.moved)) {
      throw refusal("claim_is_moving");
    }
    if (claim.no && claim.state === "asked") {
      t.patch(PLAYER_CLAIMS, claimId, { state: "refused", asks: [], updated_at: claim.no.at });
    } else {
      t.delete(PLAYER_CLAIMS, claimId);
    }
  });
}

/** Some more matches, or a look whether the one it waits for is over: for either side. */
export async function moveClaim(ctx: ClaimContext, claimId: string): Promise<ClaimOutcome> {
  const uid = signedIn(ctx);
  const claim = await claimAt(ctx.ds, claimId);
  if (!claim) throw refusal("claim_taken_back");
  if (claim.user_id !== uid && !Object.values(claim.said).includes(uid)) throw notTheirs();
  return outcome(await goOn(ctx, claim));
}

/** What the one asking has claimed, the latest first. */
export async function myClaims(ctx: ClaimContext): Promise<MyClaim[]> {
  const uid = signedIn(ctx);
  const claims = (await ctx.ds.query(PLAYER_CLAIMS, [
    { field: "user_id", op: "==", value: uid },
  ])) as (Doc & Claim)[];
  const since = ago(OVER_SHOWN);
  const shown = claims
    .filter((c) => !isOver(c) || c.updated_at > since)
    .sort((a, b) => b.asked_at.localeCompare(a.asked_at));
  return Promise.all(
    shown.map(async (claim) => {
      if (claim.state !== "asked") return told({ claim, waiting: [] });
      const { teams, missing } = await answersTo(ctx.ds, claim);
      // Everybody has said yes, and it stopped there: the app takes it on.
      if (!missing.length) return told({ claim: { ...claim, state: "moving" }, waiting: [] });
      return told(await stillAsked(ctx, claim, teams, missing));
    }),
  );
}

/** A match is over (or gone): what waited for it goes on, all the way. */
export async function claimsAfterMatch(ctx: ClaimContext, matchId: string): Promise<ClaimOutcome[]> {
  const waiting = (await ctx.ds.query(PLAYER_CLAIMS, [
    { field: "waits_for", op: "array-contains", value: matchId },
  ])) as (Doc & Claim)[];
  const moved: ClaimOutcome[] = [];
  for (const claim of waiting) {
    try {
      let stand = await goOn(ctx, claim);
      // (A bound, not a length: a thousand matches.)
      for (let i = 0; i < 100 && stand.claim.state === "moving"; i += 1) {
        stand = await goOn(ctx, stand.claim);
      }
      moved.push(outcome(stand));
    } catch (err) {
      // Whichever app asks next takes it on from here.
      console.error("Moving a player after a match failed:", err);
    }
  }
  return moved;
}

// ---------------------------------------------------------------------------
// Those who answer
// ---------------------------------------------------------------------------

/** What waits for the one asking: in one team, or in all they run. */
export async function claimsToAnswer(ctx: ClaimContext, teamId: string | null): Promise<ClaimToAnswer[]> {
  const uid = signedIn(ctx);
  const { ds } = ctx;
  if (teamId) {
    const team = await ds.getById("teams", teamId);
    if (!team || !(await runs(ds, team, uid))) return [];
  }
  const found = (await ds.query(
    PLAYER_CLAIMS,
    teamId
      ? [
          { field: "team_ids", op: "array-contains", value: teamId },
          { field: "state", op: "==", value: "asked" },
        ]
      : [{ field: "asks", op: "array-contains", value: uid }],
  )) as (Doc & Claim)[];
  const asked = found
    .filter((c) => c.user_id !== uid && !(teamId && c.said[teamId]))
    .sort((a, b) => a.asked_at.localeCompare(b.asked_at));
  if (!asked.length) return [];
  const players = [...new Set(asked.map((c) => c.player_id))];
  const [blocked, held] = await Promise.all([
    readBlocks(ds, uid),
    Promise.all(players.map(async (id) => [id, await holderOf(ds, id)] as const)),
  ]);
  const holders = new Map(held);
  // Where somebody else has a yes for the player, nobody is asked about until they take it back.
  // Nor by somebody they blocked, to whom it looks as if they had not answered yet.
  const open = asked.filter(
    (c) => !blocked.includes(c.user_id) && (holders.get(c.player_id)?.to ?? c.user_id) === c.user_id,
  );
  const claimers = [...new Set(open.map((c) => c.user_id))];
  const saidNo = open.flatMap((c) => (c.no && c.no.by !== uid ? [c.no.by] : []));
  const unanswered = [...new Set(open.flatMap((c) => c.team_ids.filter((id) => !c.said[id])))];
  const [users, careers, teams] = await Promise.all([
    ds.getByIds("users", [...new Set([...claimers, ...saidNo])]),
    careersOf(ds, [...new Set([...claimers, ...open.map((c) => c.player_id)])]),
    ds.getByIds("teams", unanswered),
  ]);
  const theirs = await runBy(ds, teams, uid);
  const user = (id: string) => users.find((u) => u.id === id);
  const questions = await Promise.all(
    open.map(async (claim) => {
      const who = user(claim.user_id);
      const answersFor = theirs.filter((t) => claim.team_ids.includes(t.id) && !claim.said[t.id]);
      if (!who || !answersFor.length) return [];
      const question: ClaimToAnswer = {
        id: claim.id,
        who: {
          id: who.id,
          name: nameOf(who),
          username: typeof who.username === "string" ? who.username : null,
          photo: photoOf(who),
          matches: figures(careers.get(who.id)).matches,
        },
        // With what they have done by now.
        player: await withLeads(ds, { ...claim.player, ...figures(careers.get(claim.player_id)) }, answersFor),
        teams: answersFor.map(named),
        askedAt: claim.asked_at,
        ...(claim.no && { saidNo: { by: claim.no.by === uid ? null : nameOf(user(claim.no.by)) } }),
      };
      return [question];
    }),
  );
  return questions.flat();
}

/**
 * A yes for every team of the player's the one answering runs, or a no for
 * good. When somebody else was quicker it answers how it stands. Neither while
 * somebody else has a yes for that player and waits for a match: a no is soon
 * said to the second, and the first may turn out to be the wrong one.
 */
export async function answerClaim(ctx: ClaimContext, claimId: string, yes: boolean): Promise<ClaimOutcome> {
  const uid = await notBlocked(ctx);
  const { ds } = ctx;
  const claim = await claimAt(ds, claimId);
  if (!claim) throw refusal("claim_taken_back");
  const theirs = await runBy(ds, await teamsOf(ds, claim.player_id, claim.team_ids), uid);
  if (!theirs.length) throw notTheirs();
  const answered = await settle(
    ctx,
    claimId,
    (now) => {
      if (now.state !== "asked") return null;
      return yes
        ? { said: { ...now.said, ...Object.fromEntries(theirs.map((t) => [t.id, uid])) } }
        : { state: "refused", asks: [], no: { by: uid, at: new Date().toISOString() } };
    },
    async (t) => {
      const holder = await holderOf(t, claim.player_id);
      if (holder && !holder.moved) throw refusal(YES_TO_ANOTHER);
    },
  );
  if (!yes) return outcome({ claim: answered, waiting: [] });
  const stand = await goOn(ctx, answered);
  if (stand.why) throw refusal(stand.why);
  return outcome(stand);
}

// ---------------------------------------------------------------------------
// The player's own link
// ---------------------------------------------------------------------------

/** `player_links/{sha256 of the secret}` (server only): whoever has the secret is that player. */
export const PLAYER_LINKS = "player_links";
const LINK_DAYS = 30;

interface LinkDoc {
  player_id: string;
  made_by: string;
  made_at: string;
  until: string;
  used_by: string | null;
  /**
   * The accounts it did not fit: it asks about them, whatever they are called
   * by now, and so does every link after it. Here and not on the claim, which
   * is gone when they take it back.
   */
  doubted?: string[];
}

const linkIdOf = (token: string) => createHash("sha256").update(token).digest("hex");

const linkAt = async (ds: DataSource, token: string) =>
  (await ds.getById(PLAYER_LINKS, linkIdOf(token))) as unknown as (LinkDoc & { id: string }) | null;

/** A link to send to the player, by somebody who runs every team of theirs. It replaces the last. */
export async function makePlayerLink(
  ctx: ClaimContext,
  teamId: string,
  playerId: string,
): Promise<{ token: string; until: string; player: NamedPlayer }> {
  const uid = await notBlocked(ctx);
  const { ds } = ctx;
  const player = (await withoutAccount(ds, playerId)) as unknown as Doc;
  const teams = await teamsOf(ds, playerId);
  const own = await runBy(ds, teams, uid);
  if (!own.some((t) => t.id === teamId)) throw notTheirs();
  if (own.length < teams.length) throw new DbQueryError("in_other_teams", "42501");
  if (await holderOf(ds, playerId)) throw refusal(PLAYER_GONE);
  await spend(ctx, uid, "invite");
  const token = randomBytes(18).toString("base64url");
  const until = new Date(Date.now() + LINK_DAYS * DAY).toISOString();
  await runScoringTransaction(ctx, async (t) => {
    const last = await t.where<LinkDoc>(PLAYER_LINKS, [["player_id", "==", playerId]]);
    for (const link of last) t.delete(PLAYER_LINKS, link.id);
    const link: LinkDoc = {
      player_id: playerId,
      made_by: uid,
      made_at: new Date().toISOString(),
      until,
      used_by: null,
      doubted: last.flatMap((l) => l.doubted ?? []),
    };
    t.put(PLAYER_LINKS, linkIdOf(token), link);
  });
  // The team it is sent from is the one they know.
  const team = own.find((t) => t.id === teamId)!;
  const told = { ...(await aboutOne(ds, player)), teams: [named(team)] };
  return { token, until, player: await withLeads(ds, told, teams) };
}

/** From now on every link to that player asks about them. */
const doubt = (ctx: ClaimContext, playerId: string, uid: string): Promise<void> =>
  runScoringTransaction(ctx, async (t) => {
    for (const link of await t.where<LinkDoc>(PLAYER_LINKS, [["player_id", "==", playerId]])) {
      t.patch(PLAYER_LINKS, link.id, { doubted: [...new Set([...(link.doubted ?? []), uid])] });
    }
  });

/**
 * The player a link gives, while it does: in date, nobody has them, and the
 * one who made it still runs all their teams.
 */
async function givenBy(ctx: ClaimContext, link: LinkDoc): Promise<{ player: Doc; teams: Doc[] } | null> {
  const { ds } = ctx;
  if (link.until < ago(0)) return null;
  const player = await ds.getById("users", link.player_id);
  if (player?.is_placeholder !== true || (await holderOf(ds, link.player_id))) return null;
  const teams = await teamsOf(ds, link.player_id);
  if (!teams.length || (await runBy(ds, teams, link.made_by)).length < teams.length) return null;
  return (await ctx.isBlocked?.(link.made_by)) ? null : { player, teams };
}

/** What opening a link shows, signed in or not. */
export async function readPlayerLink(ctx: ClaimContext, token: string): Promise<OpenedLink> {
  const { ds, uid } = ctx;
  const nothing = (state: OpenedLink["state"]) => ({ state, player: null, from: null });
  const link = await linkAt(ds, token);
  if (!link) return nothing("over");
  if (link.used_by && link.used_by !== uid) return nothing("used");
  const maker = async () => nameOf(await ds.getById("users", link.made_by));
  const mine = uid ? await claimAt(ds, claimIdOf(link.player_id, uid)) : null;
  if (mine && mine.state !== "refused") {
    return { state: "yours", player: mine.player, from: await maker() };
  }
  const given = await givenBy(ctx, link);
  if (!given) return nothing("over");
  const own = link.made_by === uid;
  const player = await aboutOne(ds, given.player);
  return {
    state: own ? "own" : "open",
    player: own ? await withLeads(ds, player, given.teams) : player,
    from: await maker(),
  };
}

/**
 * Whoever opens the link and signs in is that player: the one who made it has
 * said yes for all their teams. A link goes round, though: somebody whose name
 * does not fit is asked about, as if they had tapped "That's me", and so is
 * somebody who was told no before it was made. However often they open it,
 * that takes an answer. The link stays good for the one it was meant for.
 */
export async function takePlayerLink(ctx: ClaimContext, token: string): Promise<ClaimOutcome> {
  const uid = await notBlocked(ctx);
  const { ds } = ctx;
  const link = await linkAt(ds, token);
  if (!link) throw refusal("link_is_over");
  if (link.used_by && link.used_by !== uid) throw refusal("link_was_used");
  if (link.made_by === uid) throw refusal("link_is_own");
  const playerId = link.player_id;
  const id = claimIdOf(playerId, uid);
  const last = await claimAt(ds, id);
  const before = unlessLinkIsNewer(last, link);
  if (before?.state === "refused") throw refusal("said_no_before");
  const given = !before || before.state === "asked" ? await givenBy(ctx, link) : null;
  if (!given) {
    // Taken already, and the answer was lost or they are back to look.
    if (before) return outcome(await goOn(ctx, before));
    throw refusal("link_is_over");
  }
  const { player, teams } = given;
  if (last?.no || link.doubted?.includes(uid)) return claimAs(ctx, uid, playerId, link);
  if (!fits(await ds.getById("users", uid), player)) {
    await doubt(ctx, playerId, uid);
    return claimAs(ctx, uid, playerId, link);
  }
  await claimable(ctx, uid, player, teams);
  const next = before ?? newClaim(await aboutOne(ds, player), uid, teams);
  const claim = await runScoringTransaction(ctx, async (t) => {
    const [still, claimed] = await Promise.all([
      t.doc<LinkDoc>(PLAYER_LINKS, link.id),
      t.doc<ClaimDoc>(PLAYER_CLAIMS, id),
    ]);
    const there = unlessLinkIsNewer(claimed, link);
    if (!still) throw refusal("link_is_over");
    if (still.used_by && still.used_by !== uid) throw refusal("link_was_used");
    if (there && there.state !== "asked") return there;
    const taken: ClaimDoc = {
      ...(there ?? next),
      how: "link",
      team_ids: teams.map((team) => team.id),
      said: Object.fromEntries(teams.map((team) => [team.id, link.made_by])),
      updated_at: new Date().toISOString(),
    };
    t.put(PLAYER_CLAIMS, id, taken);
    t.patch(PLAYER_LINKS, link.id, { used_by: uid });
    return { ...taken, id };
  });
  return outcome(await goOn(ctx, claim));
}
