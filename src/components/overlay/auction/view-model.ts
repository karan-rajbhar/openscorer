/**
 * What the auction's big screen shows, worked out from the auction's four
 * documents: which view is up, the player on the block, the team strip and
 * how much fits on the 1920x1080 canvas. Pure (no React, no client
 * module), so the server page, the stage and the tests share it.
 */

import { deriveShortName } from "~/lib/utils";
import { drawChoices, nextDraw } from "~/lib/auction/draw";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount } from "~/lib/auction/format";
import {
  bidRefusal,
  nextBidOf,
  standingAfter,
  standingOf,
  teamTotals,
} from "~/lib/auction/rules";
import {
  categoryOf,
  statsLine,
  type Figure,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type {
  AuctionData,
  AuctionDoc,
  AuctionTeam,
  LiveDoc,
  LiveLast,
  LiveLot,
  LiveTeam,
  PoolDoc,
  PoolPlayer,
  ResultsDoc,
} from "~/lib/auction/types";
import { CUE_REPLAY_MS } from "~/lib/overlay-state";
import {
  playerDetailLine,
  playingRoleLabel,
  type PlayerDetails,
} from "~/lib/player-profile";
import { parseHex } from "../overlay-themes";
import { PACKAGE_MANIFEST } from "../packages/manifest";

// ---- the link's settings ------------------------------------------------------

/** Longest `?delay=` (seconds), as on the match overlay. */
export const MAX_DELAY_SECONDS = 120;

/** `?delay=N`: milliseconds each change is held, for a stream that lags. */
export function delayMsOf(raw: string | null | undefined): number {
  const seconds = Number(raw ?? 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(seconds, MAX_DELAY_SECONDS) * 1000;
}

/** A dark room, and a lit one: flat colours a projector shows evenly. */
const BACKDROPS: Record<string, string> = {
  night: "#0c0e1f",
  day: "#eef0f8",
};

/**
 * `?bg=night|day|#rrggbb`: the colour painted behind the stage for a
 * projector. Null (nothing, or anything else): transparent, for OBS.
 */
export function backdropOf(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase();
  if (!value) return null;
  const named = BACKDROPS[value];
  if (named) return named;
  const rgb = parseHex(value);
  return rgb
    ? `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`
    : null;
}

/** `?safe=1` (or `true`, as the match overlay spells it). */
export function safeZoneOf(raw: string | null | undefined): boolean {
  return raw === "1" || raw === "true";
}

/** Plain packages stay quiet; broadcast ones may use caps and motion. */
export function packageKindOf(theme: string): "plain" | "broadcast" {
  return PACKAGE_MANIFEST.find((p) => p.id === theme)?.kind ?? "plain";
}

// ---- which view ---------------------------------------------------------------

export type StageView = "holding" | "lot" | "sold" | "purses" | "squads";

/**
 * The view on screen. Before the auction starts: the holding card. While
 * an outcome's graphic plays, that. Otherwise what the auctioneer chose
 * (`live.screen`), and on `auto` the auction itself: the player while one
 * is on the block, the squads once it is over, the purses in between.
 */
export function stageViewOf(
  data: Pick<AuctionData, "auction" | "live">,
  cueOnAir: boolean,
): StageView {
  const { auction, live } = data;
  if (!auction || !live) return "holding";
  if (auction.status === "setup" || live.status === "setup") return "holding";
  if (cueOnAir) return "sold";
  if (live.screen !== "auto") return live.screen;
  if (live.lot) return "lot";
  return live.status === "finished" ? "squads" : "purses";
}

// ---- the outcome graphic ------------------------------------------------------

/** How long a sale or an unsold player stays up. */
export const SOLD_SHOW_MS = 8_000;

/** One outcome: its time and its player (an undo and a new sale differ). */
export function cueKeyOf(last: Pick<LiveLast, "at" | "player_id">): string {
  return `${last.at}:${last.player_id}`;
}

/**
 * Whether an outcome already there when the screen loads is still news: a
 * few seconds old by the server's clock. A reloaded OBS source must not
 * play an old sale again.
 */
export function isFreshCue(
  last: Pick<LiveLast, "at">,
  serverNowMs: number,
): boolean {
  const at = Date.parse(last.at);
  return Number.isFinite(at) && serverNowMs - at <= CUE_REPLAY_MS;
}

/** "Sold to Riverside Rangers for ₹18,000", as far as the outcome says. */
export function soldLine(
  last: Pick<LiveLast, "price">,
  team: string | null,
  rules: AuctionDoc["rules"],
): string {
  const to = team ? `Sold to ${team}` : "Sold";
  return last.price === null
    ? to
    : `${to} for ${formatAmount(last.price, rules)}`;
}

// ---- teams --------------------------------------------------------------------

/** A team's short code: its own, else the first three letters. */
export function teamCodeOf(
  team: Pick<AuctionTeam, "name" | "short_name">,
): string {
  return team.short_name || team.name.slice(0, 3).toUpperCase();
}

/** A team's code, or its whole name when another team has the same code. */
function codeAmong(team: AuctionTeam, teams: readonly AuctionTeam[]): string {
  const code = teamCodeOf(team);
  return teams.some((t) => t.id !== team.id && teamCodeOf(t) === code)
    ? team.name
    : code;
}

/**
 * What a crest without a logo shows: three letters, as team crests do
 * everywhere in the app. A short name is often a whole word ("Strikers"),
 * which reads well in a list but does not fit a crest.
 */
export function crestCodeOf(
  team: Pick<AuctionTeam, "name" | "short_name">,
): string {
  return deriveShortName(team.short_name || team.name);
}

/** A team's colour when it is one a browser can paint. */
export function teamColourOf(
  team: Pick<AuctionTeam, "primary_color"> | null | undefined,
): string | null {
  return team?.primary_color && parseHex(team.primary_color)
    ? team.primary_color
    : null;
}

export interface StripRow {
  team: AuctionTeam;
  code: string;
  /** Players bought, and the largest squad. */
  count: number;
  max: number;
  /** Purse left, short ("45.5K"). */
  left: string;
  /** Holding the bid, free to bid, or unable to. */
  state: "leading" | "open" | "out";
  /** A few words on `leading` and `out`; null when the team may bid. */
  note: string | null;
}

/** Refusals that mean the team cannot take the player at all. */
const CANNOT_HOLD = new Set([
  "squad_full",
  "category_full",
  "purse_exceeded",
  "reserve_needed",
]);

function stripStateOf(refusal: string | null): StripRow["state"] {
  if (refusal === "already_leading") return "leading";
  return refusal && CANNOT_HOLD.has(refusal) ? "out" : "open";
}

/**
 * The team's count as the server checks bids against it (`live.teams`),
 * else counted from the results.
 */
function liveTeamsOf(
  auction: Pick<AuctionDoc, "teams">,
  live: Pick<LiveDoc, "teams"> | null,
  results: Pick<ResultsDoc, "sales" | "adjustments"> | null,
): Map<string, LiveTeam> {
  const ids = auction.teams.map((team) => team.id);
  const counted = teamTotals(
    { sales: results?.sales ?? [], adjustments: results?.adjustments ?? {} },
    ids,
  );
  const byId = new Map(counted.map((team) => [team.id, team]));
  for (const team of live?.teams ?? []) {
    if (byId.has(team.id)) byId.set(team.id, team);
  }
  return byId;
}

/**
 * Every team for the strip under the player: players bought, purse left,
 * and whether it can make the next bid (`bidRefusal`, the rule the server
 * applies, so a greyed team is one whose bid would be refused).
 */
export function teamStripRows(
  auction: Pick<AuctionDoc, "teams" | "rules">,
  live: Pick<LiveDoc, "teams" | "lot"> | null,
  results: Pick<ResultsDoc, "sales" | "adjustments"> | null,
): StripRow[] {
  const { rules } = auction;
  const totals = liveTeamsOf(auction, live, results);
  const lot = live?.lot ?? null;
  return auction.teams.map((team) => {
    const total = totals.get(team.id)!;
    const standing = standingOf(rules, total);
    const refusal = lot
      ? bidRefusal(rules, lot, total, nextBidOf(rules, lot))
      : standing.slots <= 0
        ? "squad_full"
        : null;
    const state = stripStateOf(refusal);
    return {
      team,
      code: teamCodeOf(team),
      count: standing.count,
      max: rules.max_squad,
      left: formatAmount(standing.left, rules, { compact: true }),
      state,
      // Holding the bid, or why it cannot bid; what a sale now would leave
      // the team holding it is on the player's card.
      note: refusal && state !== "open" ? shortRefusal(refusal) : null,
    };
  });
}

// ---- the player on the block --------------------------------------------------

/** The latest bids listed (what the bidding panel has room for). */
export const RECENT_BIDS_SHOWN = 4;

export interface LotView {
  seq: number;
  name: string;
  /** The pool's card (photo); null when the pool no longer lists them. */
  player: PoolPlayer | null;
  /** "All-rounder", when the player has said. */
  role: string | null;
  category: string | null;
  /** "Right-hand bat · Right-arm fast", whatever is set. */
  detail: string;
  /** "12 matches · 340 runs · 9 wickets". */
  stats: string;
  /** Batting, bowling and fielding (`statSheetOf`); none before a match. */
  sheet: StatGroup[];
  /** Matches played on OpenScorer; null when the card has no figures. */
  matches: number | null;
  base: string;
  /** An unsold player brought back. */
  reoffer: boolean;
  /** The standing bid; null before the first. */
  bid: string | null;
  leader: AuctionTeam | null;
  /** The least the next bid must be. */
  next: string;
  /** The latest bids, newest first. */
  recent: Array<{ key: string; team: string; amount: string }>;
  /** When the clock runs out (server time); null: no clock. */
  deadline: string | null;
  /** Seconds each bid gives the others (the clock's whole); null: none. */
  timer: number | null;
  /**
   * The team holding the bid if the player were sold to it now: "₹2,000
   * left · 10 of 15 players". Null before the first bid.
   */
  ifSold: string | null;
}

/** The item of `list` with this id; null when there is none. */
function byId<T extends { id: string }>(
  list: readonly T[] | null | undefined,
  id: string | null,
): T | null {
  return list?.find((item) => item.id === id) ?? null;
}

/** One discipline on the big screen's sheet of figures. */
export interface StatGroup {
  title: "Batting" | "Bowling" | "Fielding";
  rows: Figure[];
  /** Said in place of the rows when the player has none. */
  empty?: string;
}

/** The most figures a discipline shows (as many as its line is wide). */
export const SHEET_ROWS = 7;

/**
 * The player's career figures by discipline, for the big screen: what the
 * room wants before it bids, each figure with its label. Figures a card
 * added before they were kept are left out; a discipline the player has
 * not taken part in says so. Nothing before a first match.
 */
export function statSheetOf(
  player: Pick<PoolPlayer, "stats">,
  rows: number = SHEET_ROWS,
): StatGroup[] {
  const s = player.stats;
  if (!s || s.matches === 0) return [];
  const num = (n: number | undefined) => (n === undefined ? null : String(n));
  const rate = (n: number | null | undefined) =>
    n === undefined ? null : n === null ? "–" : String(n);
  const pair = (a: number | undefined, b: number | undefined) =>
    a === undefined || b === undefined ? null : `${a}/${b}`;
  const group = (
    title: StatGroup["title"],
    played: boolean,
    empty: string,
    figures: Array<[string, string | null]>,
  ): StatGroup => {
    const shown = figures
      .filter((f): f is Figure => f[1] !== null)
      .slice(0, rows);
    return played && shown.length > 0
      ? { title, rows: shown }
      : { title, rows: [], empty };
  };
  const batted =
    s.innings === undefined
      ? s.runs > 0 || s.strike_rate !== null
      : s.innings > 0;
  const bowled =
    s.bowling_innings === undefined
      ? s.wickets > 0 || s.economy !== null
      : s.bowling_innings > 0;
  const fielded = !!(s.catches || s.stumpings || s.run_outs);
  return [
    group("Batting", batted, "Has not batted", [
      ["Innings", num(s.innings)],
      ["Runs", String(s.runs)],
      [
        "Highest",
        s.highest === undefined
          ? null
          : s.highest === null
            ? "–"
            : `${s.highest}${s.highest_not_out ? "*" : ""}`,
      ],
      ["Average", rate(s.average)],
      ["Strike rate", rate(s.strike_rate)],
      ["4s / 6s", pair(s.fours, s.sixes)],
      [
        "50s / 100s",
        s.fifties || s.hundreds ? pair(s.fifties, s.hundreds) : null,
      ],
    ]),
    group("Bowling", bowled, "Has not bowled", [
      ["Innings", num(s.bowling_innings)],
      ["Overs", num(s.overs)],
      ["Wickets", String(s.wickets)],
      ["Best", s.best === undefined ? null : (s.best ?? "–")],
      ["Economy", rate(s.economy)],
      ["Average", rate(s.bowling_average)],
      ["5 wickets", s.five_fors ? String(s.five_fors) : null],
    ]),
    group(
      "Fielding",
      fielded,
      s.catches === undefined ? "No figures yet" : "No catches or run outs yet",
      [
        ["Catches", num(s.catches)],
        ["Stumpings", num(s.stumpings)],
        ["Run outs", num(s.run_outs)],
      ],
    ),
  ];
}

/** What the pool's card says of a player (little, once they have left it). */
function playerLines(
  player: PoolPlayer | null,
): Pick<LotView, "role" | "detail" | "stats" | "sheet" | "matches"> {
  if (!player) {
    return {
      role: null,
      detail: "",
      stats: statsLine({ stats: null }),
      sheet: [],
      matches: null,
    };
  }
  return {
    role: playingRoleLabel(player.role),
    detail: playerDetailLine({
      batting_hand: player.batting_hand as PlayerDetails["batting_hand"],
      bowling_style: player.bowling_style as PlayerDetails["bowling_style"],
    }),
    stats: statsLine(player),
    sheet: statSheetOf(player),
    matches: player.stats?.matches ?? null,
  };
}

/** The lot's latest bids, newest first, each under its place in the log. */
function recentBids(
  auction: Pick<AuctionDoc, "teams" | "rules">,
  lot: LiveLot,
): LotView["recent"] {
  const first = Math.max(0, lot.bids - lot.recent.length);
  return lot.recent
    .map((bid, i) => {
      const team = byId(auction.teams, bid.team_id);
      return {
        key: `${first + i}:${bid.team_id}:${bid.amount}`,
        team: team ? codeAmong(team, auction.teams) : "Team",
        amount: formatAmount(bid.amount, auction.rules),
      };
    })
    .reverse()
    .slice(0, RECENT_BIDS_SHOWN);
}

/** The player on the block as the screen words it; null with nobody up. */
/**
 * Where the team holding the bid would stand if the player were sold to it
 * at the standing bid; null before the first bid.
 */
function afterSaleOf(
  rules: AuctionDoc["rules"],
  lot: LiveLot,
  teams: readonly LiveTeam[] | undefined,
) {
  const total = teams?.find((team) => team.id === lot.team_id);
  if (!total || lot.amount === null) return null;
  return standingAfter(rules, total, lot.amount);
}

export function lotViewOf(
  auction: Pick<AuctionDoc, "teams" | "rules">,
  pool: Pick<PoolDoc, "players"> | null,
  live: (Pick<LiveDoc, "lot"> & Partial<Pick<LiveDoc, "teams">>) | null,
): LotView | null {
  const lot = live?.lot;
  if (!lot) return null;
  const { rules } = auction;
  const player = byId(pool?.players, lot.player_id);
  const category = categoryOf(rules, lot.category_id);
  const after = afterSaleOf(rules, lot, live?.teams);
  return {
    seq: lot.seq,
    name: lot.name,
    player,
    ...playerLines(player),
    category: category ? category.name : null,
    base: formatAmount(lot.base, rules),
    reoffer: lot.reoffer,
    bid: lot.amount === null ? null : formatAmount(lot.amount, rules),
    leader: byId(auction.teams, lot.team_id),
    next: formatAmount(nextBidOf(rules, lot), rules),
    recent: recentBids(auction, lot),
    deadline: lot.deadline,
    timer: rules.timer_seconds,
    ifSold: after
      ? `${formatAmount(after.left, rules)} left · ${after.count} of ${rules.max_squad} players`
      : null,
  };
}

/**
 * "42 sold · 18 to come · 3 unsold": where the auction stands. Once it is
 * over, the players never brought up are "not auctioned", not to come.
 */
export function progressLine(
  summary: Pick<AuctionSummary, "sold" | "waiting" | "unsold">,
  finished = false,
): string {
  const parts = [`${summary.sold} sold`];
  if (summary.waiting.length > 0) {
    parts.push(
      `${summary.waiting.length} ${finished ? "not auctioned" : "to come"}`,
    );
  }
  if (summary.unsold.length > 0) parts.push(`${summary.unsold.length} unsold`);
  return parts.join(" · ");
}

/** "0:27" from the seconds left on the clock. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ---- fitting the canvas -------------------------------------------------------

/** rem for a pixel size on the canvas (font sizes stay in rem). */
export function rem(px: number): string {
  return `${Number((px / 16).toFixed(3))}rem`;
}

/**
 * The largest size (px, at most `maxPx`) at which `text` fits `widthPx`
 * on one line. `emPerChar` is a wide guess for a condensed face, so
 * figures never touch the edge in any package's type.
 */
export function fitFontPx(
  text: string,
  widthPx: number,
  maxPx: number,
  emPerChar = 0.5,
): number {
  const chars = Math.max(1, text.length);
  return Math.max(
    28,
    Math.min(maxPx, Math.floor(widthPx / (chars * emPerChar))),
  );
}

/** A name's size (px) on the player's card: long names step down. */
export function nameFontPx(name: string): number {
  if (name.length <= 14) return 96;
  if (name.length <= 22) return 80;
  if (name.length <= 34) return 68;
  return 56;
}

/** Width of one figure on a discipline's line (px), its gap left out. */
const SHEET_CELL_PX = 110;

/** One size for a discipline's figures: the largest that fits its longest. */
export function sheetFontPx(
  group: Pick<StatGroup, "rows">,
  dense = false,
): number {
  const most = dense ? 34 : 46;
  return group.rows.reduce(
    (px, [, value]) => Math.min(px, fitFontPx(value, SHEET_CELL_PX, most)),
    most,
  );
}

export interface RowFit {
  /** Height of each row. */
  rowPx: number;
  /** Rows a list may take, a "+N more" line included. */
  capacity: number;
}

/**
 * Rows for a list of `count` in `availablePx`: as tall as `maxPx` when
 * there is room, shrinking to `minPx`; below that the list is cut
 * (`clipRows`) rather than overflowing.
 */
export function fitRows(
  count: number,
  availablePx: number,
  minPx: number,
  maxPx: number,
): RowFit {
  const wanted = Math.floor(availablePx / Math.max(1, count));
  const rowPx = Math.max(minPx, Math.min(maxPx, wanted));
  return { rowPx, capacity: Math.max(1, Math.floor(availablePx / rowPx)) };
}

/** `list` cut to `capacity` rows: the last one says how many are left out. */
export function clipRows<T>(
  list: readonly T[],
  capacity: number,
): { shown: T[]; more: number } {
  if (list.length <= capacity) return { shown: [...list], more: 0 };
  const shown = list.slice(0, Math.max(0, capacity - 1));
  return { shown, more: list.length - shown.length };
}

/** The canvas and the frame every view sits in (clear of the corners). */
export const STAGE = {
  width: 1920,
  height: 1080,
  /** Below the sponsor and "Paused" chips in the top corners. */
  top: 96,
  /** Title safe: 5% of each dimension. */
  bottom: 54,
  side: 96,
} as const;

const FRAME_HEIGHT = STAGE.height - STAGE.top - STAGE.bottom;

/** The purse table's measures (px). */
export const PURSES = {
  headerPx: 96,
  headPx: 56,
  padPx: 16,
  minRowPx: 36,
  maxRowPx: 108,
} as const;

export interface TableFit extends RowFit {
  fontPx: number;
}

/** Row height and type for a purse table of `teams` rows. */
export function pursesLayout(teams: number): TableFit {
  const available =
    FRAME_HEIGHT - PURSES.headerPx - PURSES.headPx - PURSES.padPx * 2;
  const fit = fitRows(teams, available, PURSES.minRowPx, PURSES.maxRowPx);
  return { ...fit, fontPx: Math.min(44, Math.round(fit.rowPx * 0.5)) };
}

/** The squads board's measures (px). */
export const SQUADS = {
  headerPx: 56,
  padPx: 12,
  gapPx: 12,
  /** A team's own heading, and the space above and below its list. */
  teamHeadPx: 44,
  teamPadPx: 6,
  minRowPx: 24,
  maxRowPx: 36,
} as const;

export interface SquadsFit extends TableFit {
  /** Teams across and down. */
  cols: number;
  rows: number;
}

/**
 * The squads board for `teams` squads, the largest of `largest` players:
 * one row of teams up to five, two up to twelve, then three; each
 * player's row as tall as fits, type following it. Ten teams of fifteen
 * fit whole; beyond what fits, a squad ends in "+N more".
 */
export function squadsLayout(teams: number, largest: number): SquadsFit {
  const rows = teams <= 5 ? 1 : teams <= 12 ? 2 : 3;
  const cols = Math.max(1, Math.ceil(teams / rows));
  const body = FRAME_HEIGHT - SQUADS.headerPx - SQUADS.padPx * 2;
  const block = Math.floor((body - SQUADS.gapPx * (rows - 1)) / rows);
  const available = block - SQUADS.teamHeadPx - SQUADS.teamPadPx * 2;
  const fit = fitRows(largest, available, SQUADS.minRowPx, SQUADS.maxRowPx);
  return {
    ...fit,
    cols,
    rows,
    fontPx: Math.min(24, Math.round(fit.rowPx * 0.72 * 10) / 10),
  };
}

/** Teams across the strip: one row up to ten, then as few rows as fit. */
export function stripColumns(teams: number): number {
  if (teams <= 10) return Math.max(1, teams);
  return Math.ceil(teams / Math.ceil(teams / 10));
}

/**
 * The photos of everyone who may still come up, soonest first, for the
 * screen to fetch before they are needed.
 */
export function photosToCome({
  auction,
  pool,
  results,
  live,
}: Pick<AuctionData, "auction" | "pool" | "results" | "live">): string[] {
  if (!auction || !pool || live?.status === "finished") return [];
  const { rules } = auction;
  const sold = new Set(results?.sales.map((s) => s.player_id));
  const unsold = new Set(results?.unsold.map((u) => u.player_id));
  const choices = drawChoices(
    rules,
    pool.players,
    (id) => sold.has(id),
    (id) => unsold.has(id),
  );
  const first = nextDraw(rules.order, choices, live?.draw_from);
  const players = [
    ...(first?.players ?? []),
    ...choices.flatMap((g) => g.players),
  ];
  return [...new Set(players.flatMap((player) => player.avatar_url ?? []))];
}
