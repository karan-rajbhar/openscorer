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
import { publicDownloadUrl } from "~/lib/firebase/storage";
import { DbQueryError } from "~/lib/firebase/query-builder";
import { generateUniqueUsername, updateOwnUsername } from "~/lib/firebase/rpc/profiles";
import type { ServerClient } from "~/lib/firebase/server-client";
import { isHere } from "~/lib/former-player";
import { ownFilePath } from "~/lib/profile-photo";
import { removeAllSubscriptions } from "~/lib/push/subscriptions";
import {
  KEPT,
  MODERATORS,
  REPORTS,
  REPORT_TABLE,
  closeReport,
  isReport,
  keepPictures,
  pathBefore,
  reportId,
  samePicture,
  type KeptPicture,
  type Picture,
  type ReportDoc,
} from "./store";
import { NAME_REMOVED, REPORT_KINDS, YOUR_OWN, hidesAtOnce, reportPath, type ReportAct, type ReportKind, type ReportReason } from "./words";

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
  /** To be seen at once. */
  picture: string | null;
  /** Pictures that are seen after a tap: one that is off, or was reported as naked or sexual. `up`: it is on its pages now. */
  covered: { link: string; up: boolean }[];
  /** Since when a picture is hidden by itself, until somebody decides. */
  hidden: string | null;
  /** "Nothing wrong with it" puts a picture back. */
  back: boolean;
  /** Until when it wants dealing with. */
  due: string | null;
  /** Who made it, by name; null for a player, who is their own, and for whoever has no account. */
  maker: string | null;
  times: number;
  /** The newest first. `why` is one that an app from before there were more knows too, `reason` the one they gave. */
  said: { why: ReportReason; reason: ReportReason; text: string | null; at: string }[];
  at: string;
  open: boolean;
  /** `back`: a picture was put back with it. */
  done: { what: ReportAct; at: string; by: string; back?: boolean }[];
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

/** A picture that is on its pages now (`link`), and where it is kept once it is taken off. */
interface Up extends Picture {
  link: string;
}

function picturesOf(kind: ReportKind, thing: Doc | null): Up[] {
  const { folder, columns } = PICTURES[kind] ?? { folder: "", columns: [] };
  return columns.flatMap((field) => {
    const link = textOf(thing?.[field]);
    if (!thing || !link) return [];
    const own = ownFilePath(link, folder, thing.id);
    return [{ field, link, path: own && `${KEPT}/${folder}/${own}`, url: own ? null : link }];
  });
}

/** What a report as naked or sexual would hide. */
export const linksUp = (kind: ReportKind, thing: Doc): string[] => picturesOf(kind, thing).map(({ link }) => link);

/** Opens one that was taken off, for who reads the reports. */
const linkOf = ({ path, key, url }: KeptPicture): string => (path ? publicDownloadUrl(path, key) : url!);

/** What went off by itself and nobody has decided about yet. Of what is gone too: whoever takes it to the police has to see it. */
function hiddenOf(report: ReportDoc, thing: Doc | null): KeptPicture[] {
  const up = picturesOf(report.kind, thing);
  return (report.kept ?? []).filter((k) => k.hidden && !up.some((p) => samePicture(p, k)));
}

/**
 * What "Nothing wrong with it" puts back: of each field the last picture that
 * was hidden, or once the report is closed taken off. Not where another is now.
 */
function backOf(report: ReportDoc, thing: Doc | null): KeptPicture[] {
  if (!thing) return [];
  const up = picturesOf(report.kind, thing);
  const last = new Map((report.kept ?? []).filter((k) => k.hidden || report.open_at === null).map((k) => [k.field, k]));
  return [...last.values()].filter((k) => !up.some((p) => p.field === k.field && !samePicture(p, k)));
}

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
  // One that is hidden: it stays off.
  if (picturesOf(report.kind, thing).length || hiddenOf(report, thing).length) acts.push("picture");
  if (thing[REPORT_TABLE[report.kind].name] !== NAME_REMOVED) acts.push("name");
  // Blocked already, unless it was reported again since.
  const blocked = report.open_at === null && report.done.some((d) => d.what === "account");
  if (maker && thing.is_placeholder !== true && !blocked) acts.push("account");
  return acts;
}

/** Never anything against oneself or another moderator; and one's own is closed by another, if there is one. */
function possible(report: ReportDoc, thing: Doc | null, { me, moderators }: Reader): ReportAct[] {
  const close: ReportAct[] = report.open_at !== null || backOf(report, thing).length ? ["fine"] : [];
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

/** So many hours India's IT Rules give for each: a week for what they do not name. */
const HOURS: Record<ReportReason, number> = {
  rude: 36,
  sexual: 2,
  child: 2,
  picture: 36,
  pretends: 2,
  about_me: 36,
  not_real: 7 * 24,
  other: 7 * 24,
};

const hoursAfter = (at: string, hours: number) => new Date(Date.parse(at) + hours * 60 * 60 * 1000).toISOString();

/**
 * Counted from the first report that nobody has answered. Null: nothing has to
 * be done in time, as about a picture that is hidden (`isOff`: what was said of
 * one at that time is about one that is).
 */
function dueOf({ open_at, said, done }: ReportDoc, isOff: (at: string) => boolean): string | null {
  if (open_at === null) return null;
  const answered = done.at(-1)?.at ?? "";
  const waiting = said.filter((s) => s.at > answered);
  // No more of them were kept, and it was only counted.
  const all = waiting.length ? waiting : [{ why: "other" as const, at: open_at }];
  const left = all.filter(({ why, at }) => !isOff(at) || !(why === "picture" || hidesAtOnce(why)));
  return left.map(({ why, at }) => hoursAfter(at, HOURS[why])).sort()[0] ?? null;
}

/** When the last of `off` went (`hidden`) with none of that moment still up: a club's logo may have gone, and its banner not. */
function goneUntil(off: KeptPicture[], hidden: KeptPicture[]): string {
  const stays = off.find((k) => !hidden.includes(k));
  return hidden.filter((k) => !stays || k.at < stays.at).at(-1)?.at ?? "";
}

/** What a moderator sees of its pictures, and until when they have to. */
function look(report: ReportDoc, thing: Doc | null): Pick<ShownReport, "picture" | "covered" | "hidden" | "back" | "due"> {
  const up = picturesOf(report.kind, thing).map(({ link }) => link);
  const hidden = hiddenOf(report, thing);
  const back = backOf(report, thing);
  const cover = report.said.some(({ why }) => hidesAtOnce(why));
  // One that went only half way is among them: its file may be here, or where it was.
  const off = report.open_at === null ? back : (report.kept ?? []).filter((k) => k.hidden);
  return {
    picture: (!cover && up[0]) || null,
    covered: [
      ...off.map(linkOf).filter((link) => !up.includes(link)).map((link) => ({ link, up: false })),
      ...(cover ? up : []).map((link) => ({ link, up: true })),
    ],
    hidden: (thing && hidden[0]?.at) ?? null,
    back: back.length > 0,
    // They may have put up another since, and what is said from then on is about that.
    due: thing && dueOf(report, (at) => (up.length ? at <= goneUntil(off, hidden) : hidden.length > 0)),
  };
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
      ...look(report, thing),
      maker,
      times: report.times,
      said: report.said.map(({ why, text, at }) => ({ why: hidesAtOnce(why) ? ("picture" as const) : why, reason: why, text, at })).reverse(),
      at: report.open_at ?? report.closed_at ?? "",
      open: report.open_at !== null,
      done: report.done.map(({ what, at, by, back }) => ({
        what,
        at,
        by: textOf(names.find((n) => n.id === by)?.full_name) ?? "Somebody",
        ...(back && { back }),
      })),
      // Nobody is left to be blocked when whoever made it has gone.
      can: possible(report, thing, reader).filter((what) => what !== "account" || report.kind === "player" || (by && isHere(by))),
    };
  });
}

/** One that is hidden can wait, but somebody may miss their picture: as long as a rude one could. */
const urgency = ({ due, hidden, at }: ShownReport): string => due ?? hoursAfter(hidden ?? at, hidden ? HOURS.rude : HOURS.other);

/** The open ones with the most urgent first. Those that are closed wait for nothing but a picture to be put back. */
export async function showReports(
  ds: DataSource,
  me: string,
  { open, closed }: { open: ReportDoc[]; closed: ReportDoc[] },
): Promise<{ open: ShownReport[]; closed: ShownReport[] }> {
  const all = await shown(ds, [...open, ...closed], await readerOf(ds, me));
  return {
    open: all.slice(0, open.length).sort((a, b) => urgency(a).localeCompare(urgency(b))),
    closed: all.slice(open.length).map((report) => ({ ...report, can: report.can.filter((what) => what === "fine") })),
  };
}

interface Case {
  db: ServerClient;
  ds: DataSource;
  kind: ReportKind;
  thing: Doc;
}

/** `field`: only while that is as it was when we looked. They may have put up another picture at this very moment. */
async function write({ db, kind, thing }: Case, patch: object, field?: string): Promise<void> {
  let update = db
    .from(REPORT_TABLE[kind].table)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", thing.id);
  if (field) update = thing[field] ? update.eq(field, thing[field]) : update.is(field, null);
  const { error } = await update;
  if (error) throw new DbQueryError(error.message);
  // A live match shows the team's or the tournament's name and picture.
  if (kind === "team") await refreshLiveMatchesFor(db, { teamId: thing.id });
  if (kind === "tournament") await refreshLiveMatchesFor(db, { tournamentId: thing.id });
  if (kind === "match") await refreshLiveState(db, thing.id);
}

/** The copy in Firebase Auth, which only they see themselves: not worth failing for. */
async function mirror({ kind, thing }: Case, patch: { photoURL?: string | null; displayName?: string }): Promise<void> {
  if (kind !== "player" || thing.is_placeholder === true) return;
  await getAdminAuth()
    .updateUser(thing.id, patch)
    .catch((err: unknown) => console.error("Mirroring a profile that was moderated failed:", err));
}

/** Takes pictures off every page, and keeps them where nobody can open them. Each step can be done again. */
async function takePicturesOff(it: Case, pictures: Picture[], hidden = false): Promise<void> {
  const kept = await keepPictures(it.ds, reportId(it.kind, it.thing.id), pictures, hidden);
  for (const { field, path, key } of kept) {
    // The file first, while the page still has its address: a picture taken off must not stay reachable.
    if (path) await it.db.storage.move(pathBefore(path), path, key, { cacheControl: "no-store" });
    await write(it, { [field]: null, ...PICTURES[it.kind]!.also }, field);
  }
  await mirror(it, { photoURL: null });
}

/** Puts them back where they were, each with its link now. A file that is nowhere stays away. */
async function putPicturesBack(it: Case, pictures: KeptPicture[]): Promise<(KeptPicture & { link: string })[]> {
  const back = [];
  for (const picture of pictures) {
    const { field, path, key, url } = picture;
    // Not among those that were kept: it never went, and its page has the link.
    const link = path ? ((await it.db.storage.move(path, pathBefore(path), key, { immutable: true })) ?? textOf(it.thing[field])) : url;
    if (!link) continue;
    // Google's goes on changing with the one they have there.
    await write(it, { [field]: link, ...(it.kind === "player" && { avatar_source: path ? "upload" : null }) }, field);
    await mirror(it, { photoURL: link });
    back.push({ ...picture, link });
  }
  return back;
}

/**
 * Hides what was reported as naked or sexual, until somebody has looked.
 * `fine`: pictures that somebody did look at. `may`: whether one more can be
 * hidden today, asked only when there is one.
 */
export async function hidePictures(it: Case, may: () => Promise<boolean>, fine: string[] = []): Promise<boolean> {
  const up = picturesOf(it.kind, it.thing).filter(({ link }) => !fine.includes(link));
  if (!up.length || !(await may())) return false;
  await takePicturesOff(it, up, true);
  return true;
}

/**
 * Nothing is wrong with it: what was off is on its pages again. `looked` as in
 * {@link act}. Null: there is one that they have not seen.
 */
async function findFine(it: Case, report: ReportDoc, looked?: string[]): Promise<{ back: KeptPicture[]; fine: string[] } | null> {
  const { picture, covered } = look(report, it.thing);
  // An app from before there were any to cover shows this one, and nothing that is off.
  const seen = looked ?? [picture];
  const off = backOf(report, it.thing);
  if (looked ? covered.some(({ link }) => !looked.includes(link)) : off.length) return null;
  const up = picturesOf(it.kind, it.thing).filter(({ link }) => seen.includes(link) || report.fine?.includes(link));
  const back = await putPicturesBack(it, off);
  return { back, fine: [...up, ...back].map(({ link }) => link) };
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

/** Does it to what is still there, and gives what the report has to say of it. Null: there is something new to look at first. */
async function change(it: Case, report: ReportDoc, what: ReportAct, looked?: string[]) {
  if (what === "fine") return findFine(it, report, looked);
  // One that is hidden is off already.
  const up = picturesOf(it.kind, it.thing);
  if (what === "picture" && up.length) await takePicturesOff(it, up);
  if (what === "name") await takeNameOff(it);
  if (what === "account") await shutOut(it.ds, makerOf(report, it.thing)!);
  return {};
}

/**
 * Does one thing about a report and writes down who did it. Each can be done
 * again: one that failed half way leaves the report open. `looked`: links of
 * the pictures they were shown; an app from before that sends none, and puts
 * none back.
 */
export async function act(
  db: ServerClient,
  ds: DataSource,
  me: string,
  id: string,
  what: ReportAct,
  looked?: string[],
): Promise<{ data: ShownReport; error: null } | { data: null; error: string } | null> {
  const report = (await ds.getById(REPORTS, id)) as unknown as ReportDoc | null;
  if (!isReport(report)) return null;
  const { kind, target_id } = report;
  const [thing, reader] = await Promise.all([ds.getById(REPORT_TABLE[kind].table, target_id), readerOf(ds, me)]);
  if (!possible(report, thing, reader).includes(what)) return { data: null, error: whyNot(report, thing, reader) };
  const changed = thing ? await change({ db, ds, kind, thing }, report, what, looked) : {};
  if (!changed) {
    const tooOld = "This version of the app cannot show you the picture. Update the app, then look again.";
    return { data: null, error: looked ? "There is another picture now. Look at it again." : tooOld };
  }
  const closed = await closeReport(ds, id, what, me, new Date(), changed);
  if (!closed) return null;
  const [now] = await shown(ds, [closed], reader);
  return { data: now!, error: null };
}
