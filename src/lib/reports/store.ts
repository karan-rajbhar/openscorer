/**
 * What was reported: one server-only document for each thing,
 * `reports/{kind}_{id}`, however many people report it. Rules deny every
 * client read and write; only who is in `moderators` is shown any of it
 * (`~/app/reports/actions`).
 *
 * `open_at` or `closed_at` is set, never both, so each list is read in its
 * order from one field, without a composite index.
 */

import type { DataSource, Doc } from "~/lib/firebase/datasource";
import { newId } from "~/lib/firebase/query-builder";
import { runScoringTransaction } from "~/lib/firebase/scoring/tx";
import { hidesAtOnce, type ReportAct, type ReportKind, type ReportReason } from "./words";

export const REPORTS = "reports";
/** Who is shown them. The owner puts them there by hand, in the Firebase console; nothing here does. */
export const MODERATORS = "moderators";

/** The collection that holds each kind, and who made one of it. */
export const REPORT_TABLE = {
  player: { table: "users", name: "full_name", maker: "id" },
  team: { table: "teams", name: "name", maker: "created_by" },
  club: { table: "clubs", name: "name", maker: "owner_id" },
  tournament: { table: "tournaments", name: "name", maker: "created_by" },
  match: { table: "matches", name: "title", maker: "created_by" },
} as const satisfies Record<ReportKind, { table: string; name: string; maker: string }>;

export const reportId = (kind: ReportKind, id: string) => `${kind}_${id}`;

/**
 * The folder of the pictures that were taken off. `storage.rules` names none
 * like it, so what is there opens only with its key (`KeptPicture`).
 */
export const KEPT = "kept";
/** For so long India's rules want what was taken off. The privacy policy says it too. */
const KEPT_MS = 180 * 24 * 60 * 60 * 1000;
/** Reports whose time is over, each time somebody opens the list. */
const DROPPED_AT_ONCE = 5;

/** What people said is kept up to here; beyond it they are only counted. */
const SAID_MAX = 100;
/** Fewer of those without an account: a script is not to push the others out. */
const SAID_UNSIGNED_MAX = 20;

const OPEN_SHOWN = 100;
const CLOSED_SHOWN = 30;

/** A picture that was taken off, as it is kept. */
export interface KeptPicture {
  /** Opens our file, for who reads the reports. No two have the same. */
  key: string;
  /** The field it was in. */
  field: string;
  /** Since when. */
  at: string;
  /** Where our own file is now. */
  path: string | null;
  /** The address of any other, such as Google's. */
  url: string | null;
  /** It went off by itself, and nobody has looked yet. */
  hidden: boolean;
}

/** Which picture it is. */
export type Picture = Pick<KeptPicture, "field" | "path" | "url">;

export const samePicture = (a: Picture, b: Picture): boolean => a.field === b.field && a.path === b.path && a.url === b.url;

export interface ReportDoc {
  id: string;
  kind: ReportKind;
  target_id: string;
  /** Its name when it was last reported. */
  name: string;
  maker_id: string | null;
  /** The accounts that reported it, each once. */
  reporters: string[];
  /** Reports, those of people without an account too. */
  times: number;
  /** `key`: whoever sent it can add their line with it. */
  said: { key: string; by: string | null; why: ReportReason; text: string | null; at: string }[];
  /** Last reported, while nobody has dealt with it. */
  open_at: string | null;
  closed_at: string | null;
  /** `back`: a picture was put back with it. */
  done: { what: ReportAct; by: string; at: string; back?: boolean }[];
  /** The pictures that were taken off, the last one at the end. */
  kept?: KeptPicture[];
  /** Until when the first of them stays. */
  kept_until?: string | null;
  /** The addresses of the pictures it had when somebody found nothing wrong with it. */
  fine?: string[];
}

/** Not so once the account was deleted: only a picture is left of it then, neither open nor closed ({@link forgetInReports}). */
export const isReport = (doc: ReportDoc | null): doc is ReportDoc => Boolean(doc && (doc.open_at ?? doc.closed_at));

export interface NewReport {
  kind: ReportKind;
  id: string;
  name: string;
  maker: string | null;
  /** The account, or null for somebody who is not signed in. */
  by: string | null;
  why: ReportReason;
  /** The addresses of the pictures that it hides. */
  up?: string[];
}

/** When something about it was last changed: what is reported after that is news. */
const changedAt = ({ done }: ReportDoc): string =>
  done.filter((d) => d.what !== "fine").at(-1)?.at ?? "";

/** Whether this account has reported it, as it is now. What hides a picture is news after anything less, and while there is one that nobody has found fine. */
function reportedBy(doc: ReportDoc, by: string, why: ReportReason, up: string[]): boolean {
  if (!doc.reporters.includes(by) || up.some((link) => !doc.fine?.includes(link))) return false;
  const own = doc.said.filter((s) => s.by === by);
  return own.length === 0 || own.some((s) => s.at > changedAt(doc) && (hidesAtOnce(s.why) || !hidesAtOnce(why)));
}

/** What hides a picture is counted apart: nothing else pushes it out. */
function withSaid(said: ReportDoc["said"], next: ReportDoc["said"][number]): ReportDoc["said"] {
  const max = next.by === null ? SAID_UNSIGNED_MAX : SAID_MAX;
  const alike = said.filter((s) => (s.by === null) === (next.by === null) && hidesAtOnce(s.why) === hidesAtOnce(next.why));
  return alike.length < max ? [...said, next] : said;
}

const NOTHING_YET: Pick<ReportDoc, "reporters" | "times" | "said" | "done" | "fine"> = { reporters: [], times: 0, said: [], done: [] };

/**
 * Reports something (1 read, 1 write). `isNew` false: this account has
 * reported it already, and nothing is changed. `key`: for {@link addLine};
 * null when a line is there already, or no more are kept. `fine`: the
 * pictures that somebody has looked at and left.
 */
export async function addReport(
  ds: DataSource,
  { kind, id, name, maker, by, why, up = [] }: NewReport,
  now = new Date(),
): Promise<{ isNew: boolean; key: string | null; times: number; fine?: string[] }> {
  const at = now.toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, reportId(kind, id));
    if (doc && by !== null && reportedBy(doc, by, why, up)) {
      const own = doc.said.filter((s) => s.by === by).at(-1);
      return { isNew: false, key: own && !own.text ? own.key : null, times: doc.times };
    }
    const before = doc ?? NOTHING_YET;
    const entry = { key: newId(), by, why, text: null, at };
    const said = withSaid(before.said, entry);
    const next: Omit<ReportDoc, "id"> = {
      ...before,
      kind,
      target_id: id,
      name,
      maker_id: maker,
      reporters: by === null ? before.reporters : [...new Set([...before.reporters, by])],
      times: before.times + 1,
      said,
      open_at: at,
      closed_at: null,
    };
    t.put(REPORTS, reportId(kind, id), next);
    return { isNew: true, key: said.includes(entry) ? entry.key : null, times: next.times, fine: before.fine };
  });
}

/** Adds the line of text to a report just sent, once. False: there is no such report, or it has another. */
export async function addLine(ds: DataSource, docId: string, key: string, text: string): Promise<boolean> {
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, docId);
    const own = doc?.said.find((s) => s.key === key);
    // The same line sent again, as its answer was lost: it is there.
    if (!doc || !own || own.text) return own?.text === text;
    t.patch(REPORTS, docId, { said: doc.said.map((s) => (s.key === key ? { ...s, text } : s)) });
    return true;
  });
}

const untilOf = ({ at }: KeptPicture): string => new Date(Date.parse(at) + KEPT_MS).toISOString();
const keptNow = (kept: KeptPicture[]) => ({ kept, kept_until: kept[0] ? untilOf(kept[0]) : null });

/**
 * Writes pictures down as taken off, before they are: so none is ever lost,
 * and what stopped half way is found and gone on with. `hidden`: nobody has
 * looked, they go by themselves, and the report waits for somebody who does.
 */
export async function keepPictures(
  ds: DataSource,
  docId: string,
  pictures: Picture[],
  hidden: boolean,
  now = new Date(),
): Promise<KeptPicture[]> {
  const at = now.toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, docId);
    // The account was deleted at this very moment, and its pictures with it.
    if (!isReport(doc)) return [];
    const before = doc.kept ?? [];
    const off = pictures.map(({ field, path, url }): KeptPicture => {
      const was = before.find((k) => samePicture(k, { field, path, url }));
      // It went only half way, and somebody closed the report since: the file may be there, with that key.
      return was && (was.hidden || !hidden) ? was : { field, path, url, key: was?.key ?? newId(), at, hidden };
    });
    const added = off.filter((k) => !before.includes(k));
    if (added.length) {
      const kept = [...before.filter((k) => !added.some((a) => a.key === k.key)), ...added];
      // Somebody may have closed it at this very moment.
      t.patch(REPORTS, docId, { ...keptNow(kept), ...(hidden && { open_at: doc.open_at ?? at, closed_at: null }) });
    }
    return off;
  });
}

/** Writes down what was done about it, and closes it. `back`: pictures that were put back. `fine`: those that somebody found so. */
export async function closeReport(
  ds: DataSource,
  docId: string,
  what: ReportAct,
  by: string,
  now = new Date(),
  { back = [], fine }: { back?: KeptPicture[]; fine?: string[] } = {},
): Promise<ReportDoc | null> {
  const at = now.toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, docId);
    if (!doc) return null;
    const off = doc.kept?.filter((k) => !back.some((b) => b.key === k.key)).map((k) => ({ ...k, hidden: false }));
    const patch = {
      open_at: null,
      closed_at: at,
      done: [...doc.done, { what, by, at, ...(back.length > 0 && { back: true }) }],
      ...(off && keptNow(off)),
      ...(fine && { fine }),
    };
    t.patch(REPORTS, docId, patch);
    return { ...doc, ...patch };
  });
}

/** Those with the field set, the newest first: without it (null) they come last. */
async function newest(ds: DataSource, field: "open_at" | "closed_at", limit: number): Promise<ReportDoc[]> {
  const docs = await ds.query(REPORTS, [], { orderBy: [{ field, direction: "desc" }], limit });
  return docs.filter((d: Doc) => d[field] !== null) as unknown as ReportDoc[];
}

export async function readReports(ds: DataSource): Promise<{ open: ReportDoc[]; closed: ReportDoc[] }> {
  const [open, closed] = await Promise.all([
    newest(ds, "open_at", OPEN_SHOWN),
    newest(ds, "closed_at", CLOSED_SHOWN),
  ]);
  return { open, closed };
}

export const countOpen = (ds: DataSource): Promise<number> =>
  ds.count(REPORTS, [{ field: "open_at", op: ">", value: "" }]);

/** Where a file was before it was kept: the same, but for the folder. */
export const pathBefore = (path: string): string => path.slice(KEPT.length + 1);

/** Deletes the pictures that were kept their time, of a few reports. `remove`: their files, by where they are in {@link KEPT}. */
export async function dropKept(ds: DataSource, remove: (paths: string[]) => Promise<void>, now = new Date()): Promise<void> {
  const at = now.toISOString();
  const over = (k: KeptPicture) => untilOf(k) <= at;
  const due = await ds.query(REPORTS, [{ field: "kept_until", op: "<=", value: at }], { limit: DROPPED_AT_ONCE });
  for (const { id, kept = [] } of due as unknown as ReportDoc[]) {
    await remove(kept.filter(over).flatMap(({ path }) => (path ? pathBefore(path) : [])));
    await runScoringTransaction({ ds }, async (t) => {
      const doc = await t.doc<ReportDoc>(REPORTS, id);
      if (!doc) return;
      const left = (doc.kept ?? []).filter((k) => !over(k));
      if (!left.length && !isReport(doc)) t.delete(REPORTS, id);
      else t.patch(REPORTS, id, keptNow(left));
    });
  }
}

/** All of it goes, but for a picture that was taken off: that stays its time, with nothing beside it but the code of the account. */
const forgetReport = (ds: DataSource, docId: string): Promise<void> =>
  runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, docId);
    if (doc?.kept?.length) t.put(REPORTS, docId, { kind: doc.kind, target_id: doc.target_id, ...keptNow(doc.kept) });
    else t.delete(REPORTS, docId);
  });

/**
 * Somebody deleted their account. What was reported about them goes (`ids`:
 * theirs, and of players who had become them); what they reported stays for
 * whoever looks into it, without them and what they typed. Can be done again.
 */
export async function forgetInReports(ds: DataSource, uid: string, ids: string[]): Promise<void> {
  await Promise.all([ds.delete(MODERATORS, uid), ...ids.map((id) => forgetReport(ds, reportId("player", id)))]);
  for (const { id } of await ds.query(REPORTS, [{ field: "reporters", op: "array-contains", value: uid }])) {
    await runScoringTransaction({ ds }, async (t) => {
      const doc = await t.doc<ReportDoc>(REPORTS, id);
      if (!doc) return;
      t.patch(REPORTS, id, {
        reporters: doc.reporters.filter((who) => who !== uid),
        said: doc.said.map((s) => (s.by === uid ? { ...s, by: null, text: null } : s)),
      });
    });
  }
}
