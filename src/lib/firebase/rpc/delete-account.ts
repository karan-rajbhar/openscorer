/**
 * Deleting an account, for good (`/account/delete`, on the site and in the app).
 *
 * What says who somebody was goes. What they shared stays with the others,
 * without it: matches with every figure, teams, clubs, tournaments, auctions.
 * There they keep their id, and their emptied profile says "Former player".
 * Nothing that was scored is written.
 *
 * It cannot be taken back, so it is never left half done: `account_deletions`
 * says that it has begun, every step looks for what is still there and can be
 * done again, and what a server that stopped has left is finished by another
 * (`finishDeletions`). A new collection is written into
 * `delete-account.test.ts` first, which reads every document of all of them.
 */

import type { Firestore } from "firebase-admin/firestore";
import { forgetAuctionUser } from "~/lib/auction/remap";
import { AUCTION_REGISTRATIONS } from "~/lib/auction/types";
import { BLOCKS } from "~/lib/blocks/store";
import { FOLLOWS, followKey, setFollowTarget, type FollowKind } from "~/lib/follows/store";
import { FORMER_PLAYER, isHere } from "~/lib/former-player";
import { OVERLAY_STATE_COLLECTION, type OverlayStateDoc } from "~/lib/overlay-state";
import { PUSH_SUBSCRIPTIONS } from "~/lib/push/subscriptions";
import { forgetInReports } from "~/lib/reports/store";
import { CORRECTIONS_COLLECTION } from "../corrections";
import { chunk, type DataSource, type Doc } from "../datasource";
import { refreshPlayerIdentity } from "../denorm";
import { canonicalJson } from "../derive.mjs";
import { LIVE_SCORECARD_COLLECTION, type LiveScorecardDoc } from "../live-scorecard";
import { bumpLiveState, LIVE_STATE_COLLECTION, liveMatchesOf, matchRevOf, type LiveStateDoc } from "../live-state";
import { PLAYER_MATCHES_COLLECTION } from "../scorecard";
import { runScoringTransaction } from "../scoring/tx";
import { SQUAD_LEAVERS, squadLeaverId, type SquadLeaver } from "../squad-leavers";
import type { ClubMembershipsRow, RosterEntry, UsersPrivateRow } from "../types";
import { getUserPrivate, USERS_PRIVATE } from "../user-private";
import { membershipRunsClub } from "../who-may";
import { ACCOUNT_USAGE } from "./allowance";
import { PLAYER_CLAIMS, PLAYER_MERGES, claimsOn, mergeOf, underWay, type ClaimDoc, type PlayerMerge } from "./claim-docs";
import { PLAYER_LINKS } from "./claims";
import { moveSome } from "./merge-player";
import { USERNAMES_COLLECTION } from "./profiles";

export const ACCOUNT_DELETIONS = "account_deletions";

export interface DeletionContext {
  ds: DataSource;
  /** Admin Firestore; without it `ds` is changed directly (tests). */
  db?: Firestore | null;
  /** Every photo that was uploaded for that id. */
  deletePhotos: (id: string) => Promise<void>;
  /** The sign-in itself; gone already is as good. */
  deleteSignIn: (uid: string) => Promise<void>;
}

interface Deletion {
  /** The day they asked for it: all that is left of it in the end. */
  day: string;
  /** Their name, to find it where it was typed by hand; until that is done. */
  name?: string | null;
  /** When to look whether it is finished. None: it is. */
  next_at?: string;
}

/** By then a server that was at it has stopped. */
const STOPPED_MS = 10 * 60_000;
/**
 * Other servers believe a sign-in for up to a minute after it was deleted
 * (`RECHECK_MS`), and a ball scored in it is written with the name: once
 * finished, everything is looked at a second time.
 */
const AGAIN_MS = 2 * 60_000;

const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();
const isId = (id: unknown): id is string => typeof id === "string" && id !== "";
export const idsIn = (docs: Doc[], field: string) => [...new Set(docs.map((d) => d[field]).filter(isId))];
export const where = (ds: DataSource, table: string, field: string, value: string) => ds.query(table, [{ field, op: "==", value }]);
const listing = (ds: DataSource, table: string, field: string, value: string) => ds.query(table, [{ field, op: "array-contains", value }]);
const list = (doc: Doc, field: string) => (doc[field] ?? []) as string[];
/** Somebody who signs in: not a player added by name, nor who has gone. */
const hasAccount = (who: Doc) => isHere(who) && who.is_placeholder !== true;

/** Theirs, and of players who have become them: not of one who only waits to, and stays who they are. */
const idsOf = (uid: string, merges: Doc[]) => [uid, ...merges.filter((m) => underWay(m as unknown as PlayerMerge)).map((m) => m.id)];

/** So many at a time. One that fails holds up none of the others, and is said once they are done. */
export async function allOf(steps: (() => Promise<unknown>)[], atOnce = 10): Promise<void> {
  const failed: unknown[] = [];
  for (const some of chunk(steps, atOnce)) {
    for (const end of await Promise.allSettled(some.map((step) => step()))) {
      if (end.status === "rejected") failed.push(end.reason);
    }
  }
  if (failed.length > 0) throw failed[0];
}

/** Changes a document as it is then, if it is there: a write that did not look would bring back one that has gone. */
async function change(ctx: DeletionContext, table: string, id: string, to: (doc: Doc) => object | "delete" | null): Promise<void> {
  await runScoringTransaction(ctx, async (t) => {
    const doc = await t.getById(table, id);
    const next = doc && to(doc);
    if (next === "delete") t.delete(table, id);
    else if (next && Object.keys(next).length > 0) t.patch(table, id, next);
  });
}

export const deleteWhere = async (ds: DataSource, table: string, field: string, value: string) => {
  const rows = await where(ds, table, field, value);
  await allOf(rows.map((r) => () => ds.delete(table, r.id)));
};

// ---------------------------------------------------------------------------
// Before the answer: who they are, what is theirs, and their say
// ---------------------------------------------------------------------------

/** What is theirs alone, by the field that says so. */
const THEIRS: [table: string, field: string][] = [
  ["stream_channels", "owner_id"],
  ["producer_tokens", "created_by"],
  [PUSH_SUBSCRIPTIONS, "user_id"],
  [USERNAMES_COLLECTION, "user_id"],
  [PLAYER_LINKS, "made_by"],
  [PLAYER_LINKS, "used_by"],
  [PLAYER_CLAIMS, "user_id"],
  [AUCTION_REGISTRATIONS, "player_id"],
  ["club_invitations", "user_id"],
  ["invitations", "accepted_by"],
];

/**
 * Deletes the account: when this ends well they are gone, for everybody who
 * looks them up and for themselves. Said again, by another phone of theirs or
 * after an answer that was lost, it does what is left to do.
 */
export async function deleteAccount(ctx: DeletionContext, uid: string): Promise<void> {
  const { ds } = ctx;
  // That it has begun, and the empty profile: neither is there without the other.
  const name = await runScoringTransaction(ctx, async (t) => {
    const [begun, profile] = await Promise.all([t.doc<Deletion>(ACCOUNT_DELETIONS, uid), t.getById("users", uid)]);
    const record: Deletion = begun ?? { day: inMs(0).slice(0, 10), name: (profile?.full_name ?? null) as string | null, next_at: inMs(STOPPED_MS) };
    if (!begun) t.put(ACCOUNT_DELETIONS, uid, record);
    t.put("users", uid, { full_name: FORMER_PLAYER, is_former: true, is_placeholder: false, username: null, avatar_url: null });
    return record.name ?? null;
  });
  const [own, merges] = await Promise.all([getUserPrivate(ds, uid), where(ds, PLAYER_MERGES, "to", uid)]);
  const ids = idsOf(uid, merges);
  await allOf([
    ...ids.map((id) => () => ctx.deletePhotos(id)),
    ...THEIRS.map(([table, field]) => () => deleteWhere(ds, table, field, uid)),
    () => ds.delete(FOLLOWS, uid),
    // In the lists of those who blocked them their id stays: what they made is still there.
    () => ds.delete(BLOCKS, uid),
    () => forgetInReports(ds, uid, ids),
    () => ds.delete(ACCOUNT_USAGE, uid),
    () => unfollow(ds, "player", uid),
    () => forgetContact(ctx, uid, own),
    () => leaveClubs(ctx, uid, own),
    () => leaveTeams(ctx, uid),
    () => forgetInvited(ctx, uid),
    ...merges.map((m) => () => forgetMerge(ctx, uid, m.id)),
    () => forgetAuctionUser(ds, uid),
    async () => {
      // The tournaments they score first: a match made now begins with who is on that list.
      const cups = await listing(ds, "tournaments", "scorer_ids", uid);
      await allOf(cups.map((c) => () => change(ctx, "tournaments", c.id, (cup) => ({ scorer_ids: list(cup, "scorer_ids").filter((id) => id !== uid) }))));
      const theirs = await Promise.all(["match_admins", "match_streamers"].map((field) => listing(ds, "matches", field, uid)));
      await allOf(idsIn(theirs.flat(), "id").map((id) => () => forgetInMatch(ctx, id, { ids, name })));
    },
  ]);
  // Last of all: by these the rest was found.
  await ds.delete(USERS_PRIVATE, uid);
  await ctx.deleteSignIn(uid);
}

/** Out of everybody's list but their own, which goes whole. */
export async function unfollow(ds: DataSource, kind: FollowKind, id: string): Promise<void> {
  const key = followKey(kind, id);
  const followers = (await listing(ds, FOLLOWS, "targets", key)).filter((f) => f.id !== id);
  await allOf(followers.map((f) => () => setFollowTarget(ds, f.id, key, false)));
}

/** Their address and number where others put them: on an invitation, with a player added by name. Another account that has the same keeps it. */
async function forgetContact(ctx: DeletionContext, uid: string, own: UsersPrivateRow | null): Promise<void> {
  const { ds } = ctx;
  for (const [field, value] of [["email", own?.email], ["phone", own?.phone]] as const) {
    if (!value) continue;
    for (const table of ["club_invitations", "invitations"]) await deleteWhere(ds, table, field, value);
    const others = idsIn(await where(ds, USERS_PRIVATE, field, value), "id").filter((id) => id !== uid);
    const accounts = idsIn((await ds.getByIds("users", others)).filter(hasAccount), "id");
    await allOf(others.filter((id) => !accounts.includes(id)).map((id) => () => change(ctx, USERS_PRIVATE, id, () => ({ [field]: null }))));
  }
}

/** The admin with an account who has been in the club longest, other than them. */
async function nextOwner(ds: DataSource, uid: string, clubId: string): Promise<Doc | null> {
  const admins = (await where(ds, "club_memberships", "club_id", clubId)).filter((m) => m.user_id !== uid && runsClub(m));
  const accounts = idsIn((await ds.getByIds("users", idsIn(admins, "user_id"))).filter(hasAccount), "id");
  const since = (m: Doc) => String(m.joined_at ?? "");
  return admins.filter((m) => accounts.includes(m.user_id as string)).sort((a, b) => since(a).localeCompare(since(b)))[0] ?? null;
}

/**
 * Their clubs go on, but not under an address or a number of theirs. One they
 * own goes to its next admin: only an owner says who the admins are.
 */
async function leaveClubs(ctx: DeletionContext, uid: string, own: UsersPrivateRow | null): Promise<void> {
  const { ds } = ctx;
  const [owned, rows] = await Promise.all([where(ds, "clubs", "owner_id", uid), where(ds, "club_memberships", "user_id", uid)]);
  const plain = (typed: unknown) => String(typed ?? "").toLowerCase().replace(/\s/g, "");
  const same = (typed: unknown, value?: string | null) => !!value && plain(typed) === plain(value);
  for (const id of new Set([...idsIn(owned, "id"), ...idsIn(rows, "club_id")])) {
    const next = idsIn(owned, "id").includes(id) ? await nextOwner(ds, uid, id) : null;
    if (next) await change(ctx, "club_memberships", next.id, () => ({ role: "owner" }));
    await change(ctx, "clubs", id, (club) => ({
      ...(next && club.owner_id === uid ? { owner_id: next.user_id } : {}),
      ...(same(club.contact_email, own?.email) ? { contact_email: null } : {}),
      ...(same(club.contact_phone, own?.phone) ? { contact_phone: null } : {}),
    }));
  }
  await allOf(rows.map((r) => () => ds.delete("club_memberships", r.id)));
}

/**
 * Out of every squad, and captain of none. Of a team in one go: were only the
 * squad's row gone, nobody would find the team again that still names them.
 */
async function leaveTeams(ctx: DeletionContext, uid: string): Promise<void> {
  const { ds } = ctx;
  const [rows, captain, vice] = await Promise.all([
    where(ds, "team_players", "user_id", uid),
    where(ds, "teams", "captain_id", uid),
    where(ds, "teams", "vice_captain_id", uid),
  ]);
  const teams = [...new Set([...idsIn(rows, "team_id"), ...idsIn([...captain, ...vice], "id")])];
  await allOf(teams.map((team_id) => () => runScoringTransaction(ctx, async (t) => {
    const [team, places] = await Promise.all([
      t.getById("teams", team_id),
      t.where("team_players", [["team_id", "==", team_id], ["user_id", "==", uid]]),
    ]);
    for (const place of places) t.delete("team_players", place.id);
    // A scorer's phone without a signal has them in its squad still (`isOfSide`).
    const left: SquadLeaver = { team_id, user_id: uid, left_at: inMs(0) };
    if (places.length > 0) t.put(SQUAD_LEAVERS, squadLeaverId(team_id, uid), left);
    if (!team) return;
    t.patch("teams", team_id, {
      ...(Array.isArray(team.roster) ? { roster: (team.roster as RosterEntry[]).filter((r) => r.user_id !== uid) } : {}),
      ...(team.captain_id === uid ? { captain_id: null } : {}),
      ...(team.vice_captain_id === uid ? { vice_captain_id: null } : {}),
    });
  })));
  const live = await liveMatchesOf(ds, teams);
  await allOf(live.map((m) => () => bumpLiveState(ds, m.id, ctx.db)));
}

/**
 * What they invited others to. An invitation can hold what several people
 * gave: only what nobody else runs goes out of it, and an empty one goes.
 */
async function forgetInvited(ctx: DeletionContext, uid: string): Promise<void> {
  const { ds } = ctx;
  for (const invite of await where(ds, "club_invitations", "invited_by", uid)) {
    if (invite.status !== "accepted" && !(await othersRun(ds, uid, "clubs", invite.club_id))) await ds.delete("club_invitations", invite.id);
  }
  for (const invite of await where(ds, "invitations", "invited_by", uid)) {
    const lost = new Set<string>();
    for (const id of new Set([...list(invite, "scorer_match_ids"), ...list(invite, "streamer_match_ids")])) {
      if (!(await othersRun(ds, uid, "matches", id))) lost.add(id);
    }
    for (const id of new Set([...list(invite, "scorer_tournament_ids"), ...list(invite, "auction_ids")])) {
      if (!(await othersRun(ds, uid, "tournaments", id))) lost.add(id);
    }
    await change(ctx, "invitations", invite.id, (now) => {
      // Answered: it is the other's by now.
      if (now.status === "accepted") return null;
      const left = Object.fromEntries(
        ["scorer_match_ids", "streamer_match_ids", "scorer_tournament_ids", "auction_owner_keys", "auction_ids"].map((field) => [field, list(now, field).filter((key) => !lost.has(key.split("|")[0]!))]),
      );
      return now.status !== "pending" || Object.values(left).every((ids) => ids.length === 0) ? "delete" : left;
    });
  }
}

/**
 * A player added by name who has become them says who they were too. One of
 * whom nothing had moved yet stays who they are, for whoever that is.
 */
async function forgetMerge(ctx: DeletionContext, uid: string, id: string): Promise<void> {
  const { ds } = ctx;
  await change(ctx, PLAYER_MERGES, id, (doc) => {
    const merge = doc as unknown as PlayerMerge;
    if (merge.to !== uid) return null;
    return underWay(merge) ? { username: null, profile: { id } } : "delete";
  });
  if ((await mergeOf(ds, id))?.to !== uid) return;
  // Whoever else said they were that player keeps the answer they got.
  const asked = (await claimsOn(ds, id)).filter((c) => c.user_id !== uid);
  await allOf(asked.map((c) => () => change(ctx, PLAYER_CLAIMS, c.id, (claim) => ({ player: { ...(claim as unknown as ClaimDoc).player, name: FORMER_PLAYER, photo: null } }))));
}

// ---------------------------------------------------------------------------
// Who else runs what they run
// ---------------------------------------------------------------------------

type Run = "matches" | "teams" | "clubs" | "tournaments";

const runsClub = (membership: Doc) => membershipRunsClub(membership as unknown as ClubMembershipsRow);

/** Whether somebody else with an account can go on with it once they are gone. */
async function othersRun(ds: DataSource, uid: string, table: Run, id: unknown): Promise<boolean> {
  const it = isId(id) ? await ds.getById(table, id) : null;
  if (!it) return false;
  const of = isId(it.tournament_id) && table === "matches" ? await ds.getById("tournaments", it.tournament_id) : null;
  const people: unknown[] = [it.created_by, it.captain_id, it.vice_captain_id, ...((it.match_admins ?? []) as string[]), of?.created_by];
  for (const clubId of new Set([table === "clubs" ? it.id : it.club_id, of?.club_id].filter(isId))) {
    const [club, members] = await Promise.all([ds.getById("clubs", clubId), where(ds, "club_memberships", "club_id", clubId)]);
    people.push(club?.owner_id, ...members.filter(runsClub).map((m) => m.user_id));
  }
  const others = await ds.getByIds("users", [...new Set(people.filter(isId))].filter((who) => who !== uid));
  return others.some(hasAccount);
}

/** Something of theirs that nobody else can go on with; its page is `/{kind}/{id}`. */
export interface RunAlone {
  kind: Run;
  id: string;
  name: string;
}

/** Told before they go, so that they can hand it on: live matches first, as those cannot wait. */
export async function runAlone(ds: DataSource, uid: string): Promise<RunAlone[]> {
  const live = { field: "status", op: "==", value: "live" } as const;
  const [made, scored, leads, tournaments, owned, member] = await Promise.all([
    ds.query("matches", [{ field: "created_by", op: "==", value: uid }, live]),
    ds.query("matches", [{ field: "match_admins", op: "array-contains", value: uid }, live]),
    Promise.all(["created_by", "captain_id", "vice_captain_id"].map((field) => where(ds, "teams", field, uid))),
    where(ds, "tournaments", "created_by", uid),
    where(ds, "clubs", "owner_id", uid),
    where(ds, "club_memberships", "user_id", uid),
  ]);
  const clubs = await ds.getByIds("clubs", idsIn(member.filter(runsClub), "club_id"));
  const all: [Run, Doc[]][] = [
    ["matches", [...made, ...scored]],
    ["teams", leads.flat()],
    ["clubs", [...owned, ...clubs]],
    ["tournaments", tournaments.filter((t) => t.status !== "completed")],
  ];
  const alone = await Promise.all(
    all.map(async ([kind, docs]) => {
      const each = [...new Map(docs.map((d) => [d.id, d])).values()];
      const others = await Promise.all(each.map((d) => othersRun(ds, uid, kind, d.id)));
      return each.filter((_, i) => !others[i]).map((d): RunAlone => ({ kind, id: d.id, name: String(d.title ?? d.name) }));
    }),
  );
  return alone.flat();
}

// ---------------------------------------------------------------------------
// After the answer: the copies of their name
// ---------------------------------------------------------------------------

/** Whom to forget in a match: them and whoever became them; `name`: where it was typed. */
interface Forgotten {
  ids: string[];
  name: string | null;
}

/** Typed by hand; two of them are copied to the scoreboard. */
const TYPED = ["umpire1_name", "umpire2_name", "third_umpire_name", "scorer_name"] as const;

/** A text somebody typed, with the whole name in it replaced. */
const retell = <T>(text: T, name: string | null): T | string =>
  typeof text === "string" && name
    ? text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu"), FORMER_PLAYER)
    : text;

/** The scoreboard without the name: by whose id it is, else where it can be nobody else's. */
function scoreboardWithout(live: LiveStateDoc, uid: string, name: string | null): LiveStateDoc {
  const names = live.refs?.names ?? {};
  const was = names[uid] ?? name;
  const namesake = Object.entries(names).some(([id, other]) => id !== uid && other === was);
  const of = (id: string | null | undefined, stands: string | null) => (id === uid ? FORMER_PLAYER : stands);
  const said = (stands: string | null) => (was && stands === was && !namesake ? FORMER_PLAYER : stands);
  const { last_wicket: out, last_change: change } = live;
  return {
    ...live,
    striker_name: of(live.striker_id, live.striker_name),
    non_striker_name: of(live.non_striker_id, live.non_striker_name),
    current_bowler_name: of(live.bowler_id, live.current_bowler_name),
    last_ball_dismissed_player: said(live.last_ball_dismissed_player),
    last_ball_fielder: said(live.last_ball_fielder),
    ...(out ? { last_wicket: { ...out, name: of(out.player_id, out.name), bowler_name: said(out.bowler_name) } } : {}),
    ...(change ? { last_change: { ...change, name: of(change.uid, change.name) } } : {}),
    ...(uid in names ? { refs: { ...live.refs, names: { ...names, [uid]: FORMER_PLAYER } } } : {}),
  };
}

/**
 * One match in one go: their say over it, and their name on the scoreboard, the
 * scorecard and the stream. No innings, over or record is touched, and nothing
 * is written where they are not named.
 */
async function forgetInMatch(ctx: DeletionContext, id: string, { ids, name }: Forgotten): Promise<void> {
  const uid = ids[0]!;
  await runScoringTransaction(ctx, async (t) => {
    const [match, live, card, overlay] = await Promise.all([
      t.getById("matches", id),
      t.doc<LiveStateDoc>(LIVE_STATE_COLLECTION, id),
      t.doc<LiveScorecardDoc>(LIVE_SCORECARD_COLLECTION, id),
      t.doc<OverlayStateDoc>(OVERLAY_STATE_COLLECTION, id),
    ]);
    const typed = Object.fromEntries(TYPED.filter((field) => name && match?.[field] === name).map((field) => [field, FORMER_PLAYER]));
    const say = Object.fromEntries(
      ["match_admins", "match_streamers"].flatMap((field) => {
        const who = match?.[field] as string[] | null | undefined;
        return who?.includes(uid) ? [[field, who.filter((other) => other !== uid)]] : [];
      }),
    );
    const own = { ...typed, ...say };
    const changed = Object.keys(own).length > 0;
    if (changed) t.patch("matches", id, own);

    const { umpire1_name = live?.umpire1_name, umpire2_name = live?.umpire2_name } = typed;
    const board = live && {
      ...scoreboardWithout(live, uid, name),
      ...(changed ? { umpire1_name, umpire2_name, match_rev: matchRevOf({ ...match, ...own }) } : {}),
    };
    if (board && canonicalJson(board) !== canonicalJson(live)) {
      // As `bumpLiveState` tells of a change the scoreboard does not show; its copy on the scorecard follows.
      t.put(LIVE_STATE_COLLECTION, id, { ...board, events: [], updated_at: inMs(0), version: (live.version ?? 0) + 1, overs_changed: [], innings_changed: [], client_action: null });
    }
    if (card?.players.some((player, i) => player === uid && card.names[i] !== FORMER_PLAYER)) {
      const names = card.names.map((was, i) => (card.players[i] === uid ? FORMER_PLAYER : was));
      t.put(LIVE_SCORECARD_COLLECTION, id, { ...card, names, version: (card.version ?? 0) + 1, updated_at: inMs(0) });
    }
    if (!overlay) return;
    const { strap, scene, snapshots } = overlay;
    const leaders = snapshots?.leaderboard;
    // One word in a text can be somebody else's name too ("Edvin Strand"), or no name at all.
    const without = <T>(text: T) => (name && text === name ? FORMER_PLAYER : retell(text, name?.includes(" ") ? name : null));
    const shown = {
      ...(strap ? { strap: Object.fromEntries(Object.entries(strap).map(([key, text]) => [key, without(text)])) } : {}),
      ...(scene?.tickerText ? { scene: { ...scene, tickerText: without(scene.tickerText) } } : {}),
      ...(leaders ? { snapshots: { ...snapshots, leaderboard: { ...leaders, rows: leaders.rows.map((row) => (ids.includes(row.playerId ?? "") ? { ...row, name: FORMER_PLAYER } : row)) } } } : {}),
    };
    const stood = Object.fromEntries(Object.keys(shown).map((key) => [key, overlay[key as keyof OverlayStateDoc]]));
    if (canonicalJson(shown) !== canonicalJson(stood)) t.patch(OVERLAY_STATE_COLLECTION, id, { ...shown, version: (overlay.version ?? 0) + 1 });
  });
}

/** Players who had begun to become them, and can only be finished: their squads and records are found with theirs then. */
async function finishMerges({ ds, db }: DeletionContext, uid: string): Promise<void> {
  for (const doc of await where(ds, PLAYER_MERGES, "to", uid)) {
    const merge = doc as unknown as PlayerMerge;
    if (merge.done_at || !underWay(merge)) continue;
    while (!(await moveSome({ ds, db, uid }, doc.id, uid)).done);
  }
}

/** Every match that can name them, the boards, and what is written about them by their id. */
async function forgetName(ctx: DeletionContext, uid: string, name: string | null): Promise<void> {
  const { ds } = ctx;
  const [records, squads, merges, corrections, honours] = await Promise.all([
    where(ds, PLAYER_MATCHES_COLLECTION, "user_id", uid),
    where(ds, SQUAD_LEAVERS, "user_id", uid),
    where(ds, PLAYER_MERGES, "to", uid),
    where(ds, CORRECTIONS_COLLECTION, "by_uid", uid),
    where(ds, "club_hall_of_fame", "player_id", uid),
  ]);
  // An innings in play has no records, and they may be a guest in it. Only
  // where they are: another match can have an umpire of the same name.
  const boards = await ds.getByIds(LIVE_STATE_COLLECTION, idsIn(await where(ds, "matches", "status", "live"), "id"));
  const matches = await Promise.all([
    boards.filter((board) => uid in ((board as unknown as LiveStateDoc).refs?.names ?? {})),
    where(ds, "matches", "created_by", uid),
    where(ds, LIVE_STATE_COLLECTION, "last_change.uid", uid),
    // Put on and taken off again, they are in no record; and a stream shows a tournament's best.
    ...idsIn(squads, "team_id").flatMap((team) => [where(ds, "matches", "team1_id", team), where(ds, "matches", "team2_id", team)]),
    ...idsIn(records, "tournament_id").map((id) => where(ds, "matches", "tournament_id", id)),
  ]);
  const ids = idsOf(uid, merges);
  await allOf([
    ...new Set([...idsIn(records, "match_id"), ...idsIn(matches.flat(), "id")]),
  ].map((id) => () => forgetInMatch(ctx, id, { ids, name })));
  await allOf([
    () => refreshPlayerIdentity(ds, uid),
    ...corrections.map((c) => () => change(ctx, CORRECTIONS_COLLECTION, c.id, () => ({ by_name: FORMER_PLAYER }))),
    ...honours.map((h) => () => change(ctx, "club_hall_of_fame", h.id, ({ title, description }) => ({ title: retell(title, name), description: retell(description, name) }))),
  ]);
}

/**
 * What the answer did not wait for, and whatever was left: all of it from the
 * beginning, which finds nothing to do where it is done. Afterwards only the
 * day is kept.
 */
export async function finishDeletion(ctx: DeletionContext, uid: string): Promise<void> {
  const { ds } = ctx;
  const record = (await ds.getById(ACCOUNT_DELETIONS, uid)) as (Deletion & Doc) | null;
  if (!record?.next_at) return;
  const first = record.name !== undefined;
  if (!first && record.next_at > inMs(0)) return;
  await ds.update(ACCOUNT_DELETIONS, uid, { next_at: inMs(STOPPED_MS) });
  await allOf([
    () => finishMerges(ctx, uid),
    () => deleteAccount(ctx, uid),
    () => forgetName(ctx, uid, record.name ?? null),
  ], 1);
  await ds.insert(ACCOUNT_DELETIONS, [{ id: uid, day: record.day, ...(first ? { next_at: inMs(AGAIN_MS) } : {}) }]);
}

/** Whatever is due, of anybody's: one read when nothing is. */
export async function finishDeletions(ctx: DeletionContext): Promise<void> {
  for (;;) {
    const [due] = await ctx.ds.query(ACCOUNT_DELETIONS, [{ field: "next_at", op: "<=", value: inMs(0) }], { limit: 1 });
    if (!due) return;
    await finishDeletion(ctx, due.id);
  }
}
