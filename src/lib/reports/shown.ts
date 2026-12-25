/** How a report reads, on the website and in the app. */

import type { ShownReport } from "./moderate";
import { ACT_WORDS, REPORT_REASONS, YOUR_OWN, type ActWords, type ReportAct, type ReportKind, type ReportReason } from "./words";

const KIND: Record<ReportKind, string> = {
  player: "Player",
  team: "Team",
  club: "Club",
  tournament: "Tournament",
  match: "Match",
};

const isGone = ({ nameNow }: ShownReport) => nameNow === null;

export const titleOf = ({ kind, name, nameNow }: ShownReport): string => nameNow || name || KIND[kind];

/** "Team made by Asha Menon, reported 3 times". */
export const factsOf = ({ kind, maker, times }: ShownReport): string =>
  `${KIND[kind]}${maker ? ` made by ${maker}` : ""}, reported ${times === 1 ? "once" : `${times} times`}`;

/** Under "Reports", where that leads there. */
export const waitingLine = (waiting: number) => (waiting ? `${waiting} to look at` : "Nothing to look at");

/** Why, the most frequent first: "Not real, or spam (3)". */
export function reasonsOf({ said }: ShownReport): string[] {
  const often = new Map<ReportReason, number>();
  for (const { reason } of said) often.set(reason, (often.get(reason) ?? 0) + 1);
  return [...often]
    .sort(([, a], [, b]) => b - a)
    .map(([reason, n]) => (n === 1 ? REPORT_REASONS[reason] : `${REPORT_REASONS[reason]} (${n})`));
}

/** It may be a crime, whoever is right about it. */
export const aboutChild = ({ said }: ShownReport): boolean => said.some(({ reason }) => reason === "child");

/** Since when its picture is hidden, and until when it has to be dealt with: some words, the moment, and what comes after that. */
export function timesOf({ hidden, due }: ShownReport): { words: string; at: string; after?: string; late?: boolean }[] {
  const late = due !== null && Date.parse(due) <= Date.now();
  return [
    ...(hidden ? [{ words: "Hidden since", at: hidden, after: "It stays hidden until you decide." }] : []),
    ...(due ? [{ words: late ? "Overdue since" : "Deal with it by", at: due, late }] : []),
  ];
}

/** On the key that uncovers its pictures, and covers them again. */
export const coverWords = ({ covered }: ShownReport, open: boolean): string => `${open ? "Cover" : "Show"} the picture${covered.length > 1 ? "s" : ""}`;

/** Under each of them. */
export const whereItIs = (up: boolean): string => (up ? "On its pages now" : "Off its pages");
export const NOT_LOADED = "The picture could not be loaded.";

/** What has to be known before anything is done about it, or null. */
export function noteOf(report: ShownReport): string | null {
  if (isGone(report)) return "It is no longer here.";
  if (report.open && report.can.length === 0) return YOUR_OWN;
  return report.nameNow === report.name ? null : `It was called "${report.name}" when it was reported.`;
}

/** One that is hidden, with no other in its place since. */
const LEAVE_OFF: Partial<ActWords> = {
  label: "Leave the picture off",
  ask: "Leave the picture off?",
  does: "It stays off every page, and the report is closed. They can put up another one.",
};

/** What "Nothing wrong with it" says instead, where it does something else. */
function fineOf(report: ShownReport): Partial<ActWords> {
  // There is nothing left to be right or wrong.
  if (isGone(report)) return { label: "Close the report", ask: "Close the report?" };
  if (report.back && !report.open) return { label: "Put the picture back", ask: "Put the picture back?", does: "It is on every page again, where it was." };
  if (report.back) return { does: "The picture is back on every page, and the report is closed." };
  return report.hidden ? { does: "They have put up another picture since. That one stays, and the report is closed." } : {};
}

export function actWords(what: ReportAct, report: ShownReport): ActWords {
  const words = ACT_WORDS[what];
  if (what === "fine") return { ...words, ...fineOf(report) };
  if (what === "picture") return report.hidden && !report.covered.some(({ up }) => up) ? { ...words, ...LEAVE_OFF } : words;
  // Whoever made it may not be who put the name or the picture there: the one it hits is named.
  const whose = what === "account" ? (report.kind === "player" ? titleOf(report) : report.maker) : null;
  return whose ? { ...words, ask: `Block the account of ${whose}?` } : words;
}

/** What was done, as it stands in the report and is said once it is done. */
export const doneOf = ({ what, back }: Pick<ShownReport["done"][number], "what" | "back">): string => (back ? "Picture put back" : ACT_WORDS[what].done);
