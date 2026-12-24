/** How a report reads, on the website and in the app. */

import type { ShownReport } from "./moderate";
import { ACT_WORDS, REPORT_REASONS, YOUR_OWN, type ReportAct, type ReportKind, type ReportReason } from "./words";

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
  for (const { why } of said) often.set(why, (often.get(why) ?? 0) + 1);
  return [...often]
    .sort(([, a], [, b]) => b - a)
    .map(([why, n]) => (n === 1 ? REPORT_REASONS[why] : `${REPORT_REASONS[why]} (${n})`));
}

/** What has to be known before anything is done about it, or null. */
export function noteOf(report: ShownReport): string | null {
  if (isGone(report)) return "It is no longer here.";
  if (report.open && report.can.length === 0) return YOUR_OWN;
  return report.nameNow === report.name ? null : `It was called "${report.name}" when it was reported.`;
}

/** There is nothing left to be right or wrong. */
const CLOSE_GONE = { ...ACT_WORDS.fine, label: "Close the report", ask: "Close the report?" };

export function actWords(what: ReportAct, report: ShownReport) {
  if (what === "fine" && isGone(report)) return CLOSE_GONE;
  // Whoever made it may not be who put the name or the picture there: the one it hits is named.
  const whose = what === "account" ? (report.kind === "player" ? titleOf(report) : report.maker) : null;
  return whose ? { ...ACT_WORDS.account, ask: `Block the account of ${whose}?` } : ACT_WORDS[what];
}
