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
import type { ReportAct, ReportKind, ReportReason } from "./words";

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

/** What people said is kept up to here; beyond it they are only counted. */
const SAID_MAX = 100;
/** Fewer of those without an account: a script is not to push the others out. */
const SAID_UNSIGNED_MAX = 20;

const OPEN_SHOWN = 100;
const CLOSED_SHOWN = 30;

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
  done: { what: ReportAct; by: string; at: string }[];
}

export interface NewReport {
  kind: ReportKind;
  id: string;
  name: string;
  maker: string | null;
  /** The account, or null for somebody who is not signed in. */
  by: string | null;
  why: ReportReason;
}

/** When something about it was last changed: what is reported after that is news. */
const changedAt = ({ done }: ReportDoc): string =>
  done.filter((d) => d.what !== "fine").at(-1)?.at ?? "";

/** Whether this account has reported it, as it is now. */
function reportedBy(doc: ReportDoc, by: string): boolean {
  if (!doc.reporters.includes(by)) return false;
  const own = doc.said.filter((s) => s.by === by);
  return own.length === 0 || own.some((s) => s.at > changedAt(doc));
}

function withSaid(said: ReportDoc["said"], next: ReportDoc["said"][number]): ReportDoc["said"] {
  const max = next.by === null ? SAID_UNSIGNED_MAX : SAID_MAX;
  const alike = said.filter((s) => (s.by === null) === (next.by === null));
  return alike.length < max ? [...said, next] : said;
}

const NOTHING_YET = { reporters: [], times: 0, said: [], done: [] };

/**
 * Reports something (1 read, 1 write). `isNew` false: this account has
 * reported it already, and nothing is changed. `key`: for {@link addLine};
 * null when a line is there already, or no more are kept.
 */
export async function addReport(
  ds: DataSource,
  { kind, id, name, maker, by, why }: NewReport,
  now = new Date(),
): Promise<{ isNew: boolean; key: string | null; times: number }> {
  const at = now.toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, reportId(kind, id));
    if (doc && by !== null && reportedBy(doc, by)) {
      const own = doc.said.filter((s) => s.by === by).at(-1);
      return { isNew: false, key: own && !own.text ? own.key : null, times: doc.times };
    }
    const before = doc ?? NOTHING_YET;
    const entry = { key: newId(), by, why, text: null, at };
    const said = withSaid(before.said, entry);
    const next: Omit<ReportDoc, "id"> = {
      kind,
      target_id: id,
      name,
      maker_id: maker,
      reporters: by === null ? before.reporters : [...new Set([...before.reporters, by])],
      times: before.times + 1,
      said,
      open_at: at,
      closed_at: null,
      done: before.done,
    };
    t.put(REPORTS, reportId(kind, id), next);
    return { isNew: true, key: said.includes(entry) ? entry.key : null, times: next.times };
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

/** Writes down what was done about it, and closes it. */
export async function closeReport(
  ds: DataSource,
  docId: string,
  what: ReportAct,
  by: string,
  now = new Date(),
): Promise<ReportDoc | null> {
  const at = now.toISOString();
  return runScoringTransaction({ ds }, async (t) => {
    const doc = await t.doc<ReportDoc>(REPORTS, docId);
    if (!doc) return null;
    const patch = { open_at: null, closed_at: at, done: [...doc.done, { what, by, at }] };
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

/**
 * Somebody deleted their account. What was reported about them goes (`ids`:
 * theirs, and of players who had become them); what they reported stays for
 * whoever looks into it, without them and what they typed. Can be done again.
 */
export async function forgetInReports(ds: DataSource, uid: string, ids: string[]): Promise<void> {
  await Promise.all([ds.delete(MODERATORS, uid), ...ids.map((id) => ds.delete(REPORTS, reportId("player", id)))]);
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
