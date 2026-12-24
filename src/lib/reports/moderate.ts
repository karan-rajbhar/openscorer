/**
 * What somebody in `moderators/{uid}` sees of the reports, and can do.
 * Callers ask {@link isModerator} first, at every single call.
 */

import "server-only";
import { forgetAuctionUser } from "~/lib/auction/remap";
import { blockAccount } from "~/lib/firebase/account-status";
import { getAdminAuth } from "~/lib/firebase/admin";
import type { DataSource, Doc } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { refreshLiveMatchesFor, refreshLiveState } from "~/lib/firebase/live-sync";
import { DbQueryError } from "~/lib/firebase/query-builder";
import { generateUniqueUsername, updateOwnUsername } from "~/lib/firebase/rpc/profiles";
import type { ServerClient } from "~/lib/firebase/server-client";
import { isHere } from "~/lib/former-player";
import { ownFilePath } from "~/lib/profile-photo";
import { removeAllSubscriptions } from "~/lib/push/subscriptions";
import { MODERATORS, REPORTS, REPORT_TABLE, closeReport, reportId, type ReportDoc } from "./store";
import { NAME_REMOVED, REPORT_KINDS, YOUR_OWN, reportPath, type ReportAct, type ReportKind, type ReportReason } from "./words";

/** 1 read; none for somebody who is not signed in. */
export const isModerator = async (ds: DataSource, uid: string | null): Promise<boolean> =>
  uid !== null && (await ds.getById(MODERATORS, uid)) !== null;

/** A report as a moderator sees it: never who sent it. */
export interface ShownReport {
  id: string;
  kind: ReportKind;
  path: string;
  /** Its name when it was reported. */
  name: string;
  /** What it is called now; null: it is gone. */
  nameNow: string | null;
  picture: string | null;
  /** Who made it, by name; null for a player, who is their own, and for whoever has no account. */
  maker: string | null;
  times: number;
  /** The newest first. */
  said: { why: ReportReason; text: string | null; at: string }[];
  at: string;
  open: boolean;
  done: { what: ReportAct; at: string; by: string }[];
  /** What this moderator can do about it. */
  can: ReportAct[];
}

/** Where each kind has pictures of its own, and what is written beside them. */
const PICTURES: Partial<Record<ReportKind, { folder: string; columns: string[]; also?: object }>> = {
  // "none": Google's picture does not come back at the next sign-in.
  player: { folder: "user-avatars", columns: ["avatar_url"], also: { avatar_source: "none" } },
  team: { folder: "team-logos", columns: ["logo_url"] },
  club: { folder: "club-assets", columns: ["logo_url", "banner_url"] },
};

/** All else that was typed about each. */
const WRITTEN: Record<ReportKind, object> = {
  player: { location: null },
  team: { short_name: null, description: null },
  club: {
    short_name: null,
    description: null,
    location: null,
    contact_email: null,
    contact_phone: null,
    website_url: null,
    social_links: {},
  },
  tournament: { description: null, rules: null, venue: null },
  match: {
    venue: null,
    umpire1_name: null,
    umpire2_name: null,
    third_umpire_name: null,
    scorer_name: null,
    weather_conditions: null,
    pitch_conditions: null,
  },
};

const textOf = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

const picturesOf = (kind: ReportKind, thing: Doc): string[] =>
  (PICTURES[kind]?.columns ?? []).map((c) => textOf(thing[c])).filter((url) => url !== null);

/** Who made it, as it is now: a club may have gone to somebody else since. */
const makerOf = (report: ReportDoc, thing: Doc | null): string | null =>
  thing ? textOf(thing[REPORT_TABLE[report.kind].maker]) : report.maker_id;

interface Reader {
  me: string;
  moderators: ReadonlySet<string>;
}

const readerOf = async (ds: DataSource, me: string): Promise<Reader> => ({
  me,
  moderators: new Set((await ds.query(MODERATORS, [])).map((m) => m.id)),
});

/** What can be changed about a thing that is still there, and nobody's who reads reports. */
function changes(report: ReportDoc, thing: Doc, maker: string | null): ReportAct[] {
  const acts: ReportAct[] = [];
  if (picturesOf(report.kind, thing).length) acts.push("picture");
  if (thing[REPORT_TABLE[report.kind].name] !== NAME_REMOVED) acts.push("name");
  // Blocked already, unless it was reported again since.
  const blocked = report.open_at === null && report.done.some((d) => d.what === "account");
  if (maker && thing.is_placeholder !== true && !blocked) acts.push("account");
  return acts;
}

/** Never anything against oneself or another moderator; and one's own is closed by another, if there is one. */
function possible(report: ReportDoc, thing: Doc | null, { me, moderators }: Reader): ReportAct[] {
  const close: ReportAct[] = report.open_at === null ? [] : ["fine"];
  const maker = makerOf(report, thing);
  if (maker === me) return moderators.size === 1 ? close : [];
  if (!thing || (maker && moderators.has(maker))) return close;
  return [...changes(report, thing, maker), ...close];
}

function whyNot(report: ReportDoc, thing: Doc | null, { me, moderators }: Reader): string {
  const maker = makerOf(report, thing);
  if (maker === me) return YOUR_OWN;
  if (maker && moderators.has(maker)) return "This belongs to another moderator, so it cannot be changed here.";
  return "That can no longer be done. Look at it again.";
}

/** The reports with their things as they are now, and the names of who did what. */
async function shown(ds: DataSource, reports: ReportDoc[], reader: Reader): Promise<ShownReport[]> {
  const things = new Map<string, Doc>();
  await Promise.all(
    REPORT_KINDS.map(async (kind) => {
      const ids = reports.filter((r) => r.kind === kind).map((r) => r.target_id);
      if (!ids.length) return;
      for (const thing of await ds.getByIds(REPORT_TABLE[kind].table, ids)) things.set(reportId(kind, thing.id), thing);
    }),
  );
  const makers = new Map(
    reports.filter((r) => r.kind !== "player" && things.has(r.id)).map((r) => [r.id, makerOf(r, things.get(r.id)!)]),
  );
  const people = new Set([...reports.flatMap((r) => r.done.map((d) => d.by)), ...makers.values()]);
  people.delete(null);
  const names = people.size ? await ds.getByIds("users", [...people] as string[]) : [];
  return reports.map((report) => {
    const thing = things.get(report.id) ?? null;
    const by = names.find((n) => n.id === makers.get(report.id));
    const maker = by && isHere(by) && by.is_placeholder !== true ? textOf(by.full_name) : null;
    return {
      id: report.id,
      kind: report.kind,
      path: reportPath(report.kind, report.target_id),
      name: report.name,
      nameNow: thing && (textOf(thing[REPORT_TABLE[report.kind].name]) ?? ""),
      picture: (thing && picturesOf(report.kind, thing)[0]) ?? null,
      maker,
      times: report.times,
      said: report.said.map(({ why, text, at }) => ({ why, text, at })).reverse(),
      at: report.open_at ?? report.closed_at ?? "",
      open: report.open_at !== null,
      done: report.done.map(({ what, at, by }) => ({
        what,
        at,
        by: textOf(names.find((n) => n.id === by)?.full_name) ?? "Somebody",
      })),
      // Nobody is left to be blocked when whoever made it has gone.
      can: possible(report, thing, reader).filter((what) => what !== "account" || report.kind === "player" || (by && isHere(by))),
    };
  });
}

export async function showReports(
  ds: DataSource,
  me: string,
  { open, closed }: { open: ReportDoc[]; closed: ReportDoc[] },
): Promise<{ open: ShownReport[]; closed: ShownReport[] }> {
  const all = await shown(ds, [...open, ...closed], await readerOf(ds, me));
  return { open: all.slice(0, open.length), closed: all.slice(open.length) };
}

interface Case {
  db: ServerClient;
  ds: DataSource;
  kind: ReportKind;
  thing: Doc;
}

async function write({ db, kind, thing }: Case, patch: object): Promise<void> {
  const { error } = await db
    .from(REPORT_TABLE[kind].table)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", thing.id);
  if (error) throw new DbQueryError(error.message);
  // A live match shows the team's or the tournament's name and picture.
  if (kind === "team") await refreshLiveMatchesFor(db, { teamId: thing.id });
  if (kind === "tournament") await refreshLiveMatchesFor(db, { tournamentId: thing.id });
  if (kind === "match") await refreshLiveState(db, thing.id);
}

/** The copy in Firebase Auth, which only they see themselves: not worth failing for. */
async function mirror({ kind, thing }: Case, patch: { photoURL?: null; displayName?: string }): Promise<void> {
  if (kind !== "player" || thing.is_placeholder === true) return;
  await getAdminAuth()
    .updateUser(thing.id, patch)
    .catch((err: unknown) => console.error("Mirroring a profile that was cleared failed:", err));
}

async function takePictureOff(it: Case): Promise<void> {
  const { folder, columns, also } = PICTURES[it.kind]!;
  const files = columns
    .map((c) => ownFilePath(textOf(it.thing[c]), folder, it.thing.id))
    .filter((path) => path !== null);
  if (files.length) {
    // First, while its address is still known: a picture taken off must not stay reachable.
    const { error } = await it.db.storage.from(folder).remove(files);
    if (error) throw new Error(error.message);
  }
  await write(it, { ...Object.fromEntries(columns.map((c) => [c, null])), ...also });
  await mirror(it, { photoURL: null });
}

async function takeNameOff(it: Case): Promise<void> {
  if (it.kind === "player") {
    // Before the name: while that is there, what failed half way can be done again.
    // A sale and an owner keep the name of that day, whatever they are called now.
    await forgetAuctionUser(it.ds, it.thing.id, NAME_REMOVED);
    // The handle was made from the name, and stands on the same pages.
    const ds = derivedFieldsDataSource(it.ds);
    const handle = await generateUniqueUsername(ds, NAME_REMOVED, it.thing.id);
    const { ok, error } = await updateOwnUsername(ds, it.thing.id, handle);
    if (!ok) throw new Error(error);
  }
  await write(it, { ...WRITTEN[it.kind], [REPORT_TABLE[it.kind].name]: NAME_REMOVED });
  await mirror(it, { displayName: NAME_REMOVED });
}

async function shutOut(ds: DataSource, uid: string): Promise<void> {
  await blockAccount(uid).catch((err: { code?: string }) => {
    // They deleted it meanwhile: nobody can sign in with it either.
    if (err.code !== "auth/user-not-found") throw err;
  });
  await removeAllSubscriptions(ds, uid);
}

/**
 * Does one thing about a report and writes down who did it. Each can be done
 * again: one that failed half way leaves the report open.
 */
export async function act(
  db: ServerClient,
  ds: DataSource,
  me: string,
  id: string,
  what: ReportAct,
): Promise<{ data: ShownReport; error: null } | { data: null; error: string } | null> {
  const report = (await ds.getById(REPORTS, id)) as unknown as ReportDoc | null;
  if (!report) return null;
  const { kind, target_id } = report;
  const [thing, reader] = await Promise.all([ds.getById(REPORT_TABLE[kind].table, target_id), readerOf(ds, me)]);
  if (!possible(report, thing, reader).includes(what)) return { data: null, error: whyNot(report, thing, reader) };
  if (thing && what === "picture") await takePictureOff({ db, ds, kind, thing });
  if (thing && what === "name") await takeNameOff({ db, ds, kind, thing });
  if (what === "account") await shutOut(ds, makerOf(report, thing)!);
  const closed = await closeReport(ds, id, what, me);
  if (!closed) return null;
  const [now] = await shown(ds, [closed], reader);
  return { data: now!, error: null };
}
