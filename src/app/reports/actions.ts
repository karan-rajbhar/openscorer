"use server";

import { revalidatePath } from "next/cache";
import { adminDataSource } from "~/lib/admin-data-source";
import { allowanceRefusal } from "~/lib/allowance";
import type { DataSource, Doc } from "~/lib/firebase/datasource";
import { createServerClient, type ServerClient } from "~/lib/firebase/server";
import { isFollowId as isId } from "~/lib/follows/store";
import { act, isModerator, showReports, type ShownReport } from "~/lib/reports/moderate";
import { tooManyAtOnce, tooManyToday } from "~/lib/reports/signed-out";
import * as store from "~/lib/reports/store";
import {
  REPORT_TEXT_MAX,
  isReportAct,
  isReportKind,
  isReportReason,
  type ReportKind,
} from "~/lib/reports/words";

/**
 * Reports, for the website and the phone app: anybody may send one, signed in
 * or not; only who is in `moderators` is shown them. What was typed is never
 * logged.
 */

const DID_NOT_WORK = "That did not work. Please try again.";
const NOT_HERE = "That is no longer here.";
const NOT_LOADED = "Could not load the reports.";

const refused = (error: string) => ({ data: null, error });

async function signedIn() {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return { db, uid: user?.id ?? null };
}

/** Why no report is taken from them now, or null. */
const tooMany = async (db: ServerClient, ds: DataSource, uid: string | null): Promise<string | null> =>
  uid ? allowanceRefusal(db, "report") : ((await tooManyAtOnce()) ?? tooManyToday(ds));

/** `is_former`: who deleted their account. They have no page, and nobody is to be kept from them. */
const hasGone = (thing: Doc | null): thing is null => !thing || thing.is_former === true;

/** Whoever made it, for "Block whoever made this too": nobody for one's own, or without an account to block with. */
async function makerFor(
  ds: DataSource,
  { kind, name, maker, uid }: { kind: ReportKind; name: string; maker: string | null; uid: string | null },
): Promise<{ id: string; name: string } | null> {
  if (!uid || !maker || maker === uid) return null;
  if (kind === "player") return { id: maker, name };
  const user = await ds.getById("users", maker);
  return hasGone(user) ? null : { id: maker, name: String(user.full_name ?? "") };
}

export interface SentReport {
  /** For {@link addToReport}; null when a line was added before. */
  key: string | null;
  maker: { id: string; name: string } | null;
}

/** Reports a player, team, club, tournament or match, for one of the reasons. */
export async function sendReport(
  kind: string,
  id: string,
  why: string,
): Promise<{ data: SentReport; error: null } | { data: null; error: string }> {
  if (!isReportKind(kind) || !isId(id) || !isReportReason(why)) return refused(DID_NOT_WORK);
  try {
    const { db, uid } = await signedIn();
    const ds = adminDataSource();
    const limited = await tooMany(db, ds, uid);
    if (limited) return refused(limited);

    const fields = store.REPORT_TABLE[kind];
    const thing = await ds.getById(fields.table, id);
    if (hasGone(thing)) return refused(NOT_HERE);
    const name = String(thing[fields.name] ?? "");
    const maker = typeof thing[fields.maker] === "string" ? (thing[fields.maker] as string) : null;
    const { isNew, key, times } = await store.addReport(ds, { kind, id, name, maker, by: uid, why });
    if (isNew) {
      // For an alert by email: no name in it, and nothing that was typed.
      const message = `[report] ${kind} ${id}: ${why}, reported ${times === 1 ? "once" : `${times} times`}`;
      console.warn(JSON.stringify({ severity: "WARNING", message, kind, id, why, times }));
    }
    return { data: { key, maker: await makerFor(ds, { kind, name, maker, uid }) }, error: null };
  } catch (err) {
    console.error("sendReport failed:", err);
    return refused(DID_NOT_WORK);
  }
}

/** Adds a line of text to a report just sent, by the key it was answered with. */
export async function addToReport(
  kind: string,
  id: string,
  key: string,
  text: string,
): Promise<{ error: string | null }> {
  if (!isReportKind(kind) || !isId(id) || typeof key !== "string" || typeof text !== "string") {
    return { error: DID_NOT_WORK };
  }
  const line = [...text.replace(/\s+/g, " ").trim()].slice(0, REPORT_TEXT_MAX).join("");
  if (!line) return { error: null };
  try {
    const { uid } = await signedIn();
    const limited = uid ? null : await tooManyAtOnce();
    if (limited) return { error: limited };
    const added = await store.addLine(adminDataSource(), store.reportId(kind, id), key, line);
    return { error: added ? null : DID_NOT_WORK };
  } catch (err) {
    console.error("addToReport failed:", err);
    return { error: DID_NOT_WORK };
  }
}

/** How many wait to be looked at, for the row that leads there. No data and no error: they do not read them. */
export async function reportsWaiting(): Promise<{ data: number | null; error: string | null }> {
  try {
    const { uid } = await signedIn();
    const ds = adminDataSource();
    return { data: (await isModerator(ds, uid)) ? await store.countOpen(ds) : null, error: null };
  } catch (err) {
    console.error("reportsWaiting failed:", err);
    return refused(NOT_LOADED);
  }
}

/** All that is open, and what was dealt with last. No data and no error: they may not read them. */
export async function readReports(): Promise<{
  data: { open: ShownReport[]; closed: ShownReport[] } | null;
  error: string | null;
}> {
  try {
    const { uid } = await signedIn();
    const ds = adminDataSource();
    if (!uid || !(await isModerator(ds, uid))) return { data: null, error: null };
    return { data: await showReports(ds, uid, await store.readReports(ds)), error: null };
  } catch (err) {
    console.error("readReports failed:", err);
    return refused(NOT_LOADED);
  }
}

/** Does one thing about a report (`ACT_WORDS`). */
export async function actOnReport(
  id: string,
  what: string,
): Promise<{ data: ShownReport; error: null } | { data: null; error: string }> {
  try {
    const { db, uid } = await signedIn();
    const ds = adminDataSource();
    // First: nobody else is to tell by the answer what there is.
    if (!uid || !(await isModerator(ds, uid)) || !isId(id) || !isReportAct(what)) return refused(NOT_HERE);
    const done = await act(db, ds, uid, id, what);
    if (!done) return refused(NOT_HERE);
    if (done.data) revalidatePath("/", "layout");
    return done;
  } catch (err) {
    console.error("actOnReport failed:", err);
    return refused(DID_NOT_WORK);
  }
}
