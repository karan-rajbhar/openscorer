import { auctionFileName, playersCsv, squadsCsv } from "~/lib/auction/export";
import type { StatsTab } from "~/lib/club-stats-export";
import type { Match } from "~/lib/match-types";
import type { LiveAuction } from "../auction/use-live-auction";

/** The files the app gives out, and what is said of each. No phone code: tested in `src/lib/app-files`. */

export type Kind = "pdf" | "csv" | "json";
export type How = "share" | "save";
/** Where a file can be kept on this phone (`./downloads`); null: only sent to another app. */
export type SavesTo = "downloads" | "share sheet" | null;

export interface AppFile {
  kind: Kind;
  /** In the rows, and in what is said of it: "the report". */
  called: string;
  /** What is in it. */
  note: string;
  /** Its name, should the site send none. */
  name: string;
  /** Where the site makes it, or the app itself. */
  from: string | (() => string | Promise<string>);
  /** Another one when what it holds has changed: the report of a moment ago has an older score. Without it nothing tells, and the file is fetched each time. */
  state?: string;
}

/** In bytes. A phone stores 255, and gives a second one of this name a "(1)". */
const NAME_ROOM = 200;

const inBytes = (text: string) => new TextEncoder().encode(text).length;

/** The name under which a file is sent and saved: the site's (RFC 5987), without what a phone would take for a folder or refuse. */
export function nameOf({ kind, name }: Pick<AppFile, "kind" | "name">, disposition: string | null): string {
  let real = name;
  try {
    real = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "")?.[1] ?? name);
  } catch {
    // Not a name at all: ours, then.
  }
  const letters = real.replace(new RegExp(`\\.${kind}$`, "i"), "").replace(/[\p{Cc}\s\\/:*?"<>|%#[\]{}^`]+/gu, " ").replace(/^[. ]+/, "").trim();
  let fits = "";
  for (const letter of letters) {
    if (inBytes(fits + letter) > NAME_ROOM) break;
    fits += letter;
  }
  return `${fits || "report"}.${kind}`;
}

/** Of the site's, with the days and times in it, and in its name, by this phone's clock. */
function ofSite(path: string): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone ? `${path}${path.includes("?") ? "&" : "?"}tz=${encodeURIComponent(zone)}` : path;
}

/** Null before the first ball, a wide too: there is nothing to report. */
export function matchReport(match: Match): AppFile | null {
  const innings = match.innings ?? [];
  if (!innings.some((i) => i.total_balls > 0 || i.total_runs > 0)) return null;
  return {
    kind: "pdf", called: "the report", note: "PDF with scorecards, charts and every over",
    name: `${match.team1.name} v ${match.team2.name}`,
    from: ofSite(`/matches/${match.id}/report.pdf`),
    // All of it: another batter for a four, or a name put right, changes no total.
    state: JSON.stringify(match),
  };
}

/** All of a club's figures, or one of its tables. */
export function clubFiles({ id, name }: { id: string; name: string }, tab?: StatsTab): AppFile[] {
  const of = tab ? `?tab=${tab}` : "";
  const called = `${name} ${tab ?? "statistics"}`;
  return [
    { kind: "pdf", called: "the PDF", note: "To read or print", name: called, from: ofSite(`/clubs/${id}/stats-report.pdf${of}`) },
    { kind: "csv", called: "the spreadsheet", note: "For Excel or Google Sheets", name: called, from: ofSite(`/clubs/${id}/stats.csv${of}`) },
  ];
}

/** Of an auction that is over, as the site has them; none while nobody is in a team. */
export function auctionFiles({ id, auction, pool, results, sum, status }: Pick<LiveAuction, "id" | "auction" | "pool" | "results" | "sum" | "status">): AppFile[] {
  if (status !== "finished" || sum.sold === 0) return [];
  return [
    { kind: "pdf", called: "the report", note: "PDF with every squad and price", name: `${auction.name} auction`, from: ofSite(`/tournaments/${id}/auction/report.pdf`), state: String(results?.version) },
    { kind: "csv", called: "the squad list", note: "Who went where, for Excel or Google Sheets", name: auctionFileName(auction.name, "squads"), from: () => squadsCsv(auction, sum) },
    { kind: "csv", called: "the player list", note: "Sold or not, with their figures", name: auctionFileName(auction.name, "players"), from: () => playersCsv(auction, pool, sum, status) },
  ];
}

/** What is offered for a file. */
export const rowsOf = ({ called, note }: Pick<AppFile, "called" | "note">, to: SavesTo): { how: How; title: string; note: string }[] => [
  { how: "share", title: `${to === "share sheet" ? "Share or save" : "Share"} ${called}`, note },
  ...(to === "downloads" ? [{ how: "save" as const, title: `Download ${called}`, note: "Into your phone's Downloads" }] : []),
];
