/**
 * The auction as people read it: each team's squad with what it cost and
 * what the team has left, who is still to come, who went unsold and the
 * biggest buys. One model for the board, the auctioneer's screen, the big
 * screen, the share image and the report, so they cannot disagree.
 */

import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { formatAmount, playersText } from "./format";
import {
  basePriceOf,
  floorPrice,
  standingOf,
  teamTotals,
  type Standing,
} from "./rules";
import type {
  AuctionCategory,
  AuctionDoc,
  AuctionRules,
  AuctionTeam,
  LiveLot,
  PoolDoc,
  PoolPlayer,
  PoolStats,
  ResultsDoc,
  SaleKind,
  UnsoldEntry,
} from "./types";

export interface SquadPlayer {
  id: string;
  name: string;
  price: number;
  kind: SaleKind;
  category_id: string | null;
  /** The pool's card for the player; null once they have left the pool. */
  player: PoolPlayer | null;
}

export interface TeamSummary {
  team: AuctionTeam;
  /** Dearest first. */
  players: SquadPlayer[];
  standing: Standing;
}

export interface Buy extends SquadPlayer {
  team: AuctionTeam;
}

export interface AuctionSummary {
  teams: TeamSummary[];
  /** Never brought up, A to Z. */
  waiting: PoolPlayer[];
  /** Brought up and passed, with how often. */
  unsold: Array<{ player: PoolPlayer; entry: UnsoldEntry }>;
  /** The player on the block. */
  on_block: PoolPlayer | null;
  sold: number;
  total_spent: number;
  /** Everyone a team paid for, dearest first. */
  buys: Buy[];
  /** The first few of them. */
  top_buys: Buy[];
}

export const TOP_BUYS = 5;

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name);
}

/** A player the pool no longer lists, from what the results kept. */
function ghost(id: string, name: string): PoolPlayer {
  return {
    id,
    name,
    username: null,
    avatar_url: null,
    role: null,
    batting_hand: null,
    bowling_style: null,
    category_id: null,
    base_price: null,
    stats: null,
  };
}

export function summarise(
  auction: Pick<AuctionDoc, "teams" | "rules">,
  pool: Pick<PoolDoc, "players"> | null,
  results: Pick<ResultsDoc, "sales" | "unsold" | "adjustments"> | null,
  live: { lot: Pick<LiveLot, "player_id" | "name"> | null } | null,
): AuctionSummary {
  const players = pool?.players ?? [];
  const sales = results?.sales ?? [];
  const passed = results?.unsold ?? [];
  const card = new Map(players.map((p) => [p.id, p]));
  const totals = teamTotals(
    { sales, adjustments: results?.adjustments ?? {} },
    auction.teams.map((team) => team.id),
  );

  const teams: TeamSummary[] = auction.teams.map((team, i) => ({
    team,
    players: sales
      .filter((sale) => sale.team_id === team.id)
      .map((sale) => ({
        id: sale.player_id,
        name: sale.name,
        price: sale.price,
        kind: sale.kind,
        category_id: sale.category_id,
        player: card.get(sale.player_id) ?? null,
      }))
      .sort((a, b) => b.price - a.price || byName(a, b)),
    standing: standingOf(auction.rules, totals[i]!),
  }));

  const sold = new Set(sales.map((sale) => sale.player_id));
  const out = new Set(passed.map((entry) => entry.player_id));
  const blockId = live?.lot?.player_id ?? null;
  const buys: Buy[] = teams
    .flatMap((t) => t.players.map((player) => ({ ...player, team: t.team })))
    .filter((buy) => buy.price > 0)
    .sort((a, b) => b.price - a.price || byName(a, b));

  return {
    teams,
    waiting: players
      .filter((p) => !sold.has(p.id) && !out.has(p.id) && p.id !== blockId)
      .sort(byName),
    unsold: passed
      .filter((entry) => entry.player_id !== blockId)
      .map((entry) => ({
        player: card.get(entry.player_id) ?? ghost(entry.player_id, entry.name),
        entry,
      }))
      .sort((a, b) => byName(a.player, b.player)),
    on_block: blockId
      ? (card.get(blockId) ?? ghost(blockId, live?.lot?.name ?? "Player"))
      : null,
    sold: sales.length,
    total_spent: teams.reduce((sum, t) => sum + t.standing.spent, 0),
    buys,
    top_buys: buys.slice(0, TOP_BUYS),
  };
}

export function categoryOf(
  rules: Pick<AuctionRules, "categories">,
  id: string | null | undefined,
): AuctionCategory | null {
  return rules.categories.find((c) => c.id === id) ?? null;
}

/** Where a waiting or unsold player's bidding would start. */
export function startingPrice(
  rules: AuctionRules,
  player: PoolPlayer,
  unsold = false,
): number {
  return basePriceOf(rules, player, unsold);
}

/** "12 matches · 340 runs · 9 wickets", whatever the player has done. */
export function statsLine(player: Pick<PoolPlayer, "stats">): string {
  const stats = player.stats;
  if (!stats || stats.matches === 0) return "No matches on OpenScorer yet";
  const parts = [
    `${stats.matches} ${stats.matches === 1 ? "match" : "matches"}`,
  ];
  if (stats.runs > 0) {
    parts.push(`${stats.runs} ${stats.runs === 1 ? "run" : "runs"}`);
  }
  if (stats.wickets > 0) {
    parts.push(
      `${stats.wickets} ${stats.wickets === 1 ? "wicket" : "wickets"}`,
    );
  }
  return parts.join(" · ");
}

/** A figure as a player's card shows it: its label and its value. */
export type Figure = [label: string, value: string];

interface FigureDef {
  id: string;
  label: string;
  /** Undefined: not kept for this player (added before it was). */
  value: (s: PoolStats) => string | undefined;
}

const plain = (n: number | undefined) =>
  n === undefined ? undefined : String(n);
/** A rate or an average: a dash when it cannot be worked out. */
const rate = (n: number | null | undefined) =>
  n === undefined ? undefined : n === null ? "–" : String(n);
/** A milestone count, shown only when there is one. */
const some = (n: number | undefined) => (n ? String(n) : undefined);

const FIGURES = {
  matches: { id: "matches", label: "Matches", value: (s) => String(s.matches) },
  runs: { id: "runs", label: "Runs", value: (s) => String(s.runs) },
  innings: { id: "innings", label: "Innings", value: (s) => plain(s.innings) },
  not_outs: {
    id: "not_outs",
    label: "Not outs",
    value: (s) => plain(s.not_outs),
  },
  highest: {
    id: "highest",
    label: "Highest",
    value: (s) =>
      s.highest === undefined
        ? undefined
        : s.highest === null
          ? "–"
          : `${s.highest}${s.highest_not_out ? "*" : ""}`,
  },
  average: { id: "average", label: "Average", value: (s) => rate(s.average) },
  strike_rate: {
    id: "strike_rate",
    label: "Strike rate",
    value: (s) => rate(s.strike_rate),
  },
  fours: { id: "fours", label: "4s", value: (s) => plain(s.fours) },
  sixes: { id: "sixes", label: "6s", value: (s) => plain(s.sixes) },
  fifties: { id: "fifties", label: "50s", value: (s) => some(s.fifties) },
  hundreds: { id: "hundreds", label: "100s", value: (s) => some(s.hundreds) },
  wickets: { id: "wickets", label: "Wickets", value: (s) => String(s.wickets) },
  overs: { id: "overs", label: "Overs", value: (s) => plain(s.overs) },
  best: {
    id: "best",
    label: "Best",
    value: (s) => (s.best === undefined ? undefined : (s.best ?? "–")),
  },
  bowling_average: {
    id: "bowling_average",
    label: "Average",
    value: (s) => rate(s.bowling_average),
  },
  economy: { id: "economy", label: "Economy", value: (s) => rate(s.economy) },
  five_fors: {
    id: "five_fors",
    label: "5 wickets",
    value: (s) => some(s.five_fors),
  },
  catches: { id: "catches", label: "Catches", value: (s) => plain(s.catches) },
  stumpings: {
    id: "stumpings",
    label: "Stumpings",
    value: (s) => plain(s.stumpings),
  },
  run_outs: {
    id: "run_outs",
    label: "Run outs",
    value: (s) => plain(s.run_outs),
  },
} satisfies Record<string, FigureDef>;

const F = FIGURES;

/** What a player is picked for, in order: the first four known lead. */
const KEY_BY_ROLE: Record<string, FigureDef[]> = {
  batter: [F.matches, F.runs, F.average, F.strike_rate, F.highest, F.wickets],
  wicket_keeper: [
    F.matches,
    F.runs,
    F.average,
    F.strike_rate,
    F.highest,
    F.wickets,
  ],
  bowler: [F.matches, F.wickets, F.economy, F.best, F.bowling_average, F.runs],
};
const KEY_OTHERWISE = [F.matches, F.runs, F.wickets, F.strike_rate, F.economy];

const GROUPS: Array<{
  title: string;
  figures: FigureDef[];
  /** Whether the player took part in it. */
  played: (s: PoolStats) => boolean;
}> = [
  {
    title: "Batting",
    figures: [
      F.runs,
      F.innings,
      F.not_outs,
      F.highest,
      F.average,
      F.strike_rate,
      F.fours,
      F.sixes,
      F.fifties,
      F.hundreds,
    ],
    played: (s) =>
      s.innings === undefined
        ? s.runs > 0 || s.strike_rate !== null
        : s.innings > 0,
  },
  {
    title: "Bowling",
    figures: [
      F.wickets,
      F.overs,
      F.best,
      F.bowling_average,
      F.economy,
      F.five_fors,
    ],
    played: (s) =>
      s.bowling_innings === undefined
        ? s.wickets > 0 || s.economy !== null
        : s.bowling_innings > 0,
  },
  {
    title: "Fielding",
    figures: [F.catches, F.stumpings, F.run_outs],
    played: (s) => !!(s.catches || s.stumpings || s.run_outs),
  },
];

function known(defs: FigureDef[], stats: PoolStats): Array<[string, Figure]> {
  return defs.flatMap((def) => {
    const value = def.value(stats);
    return value === undefined ? [] : [[def.id, [def.label, value]]];
  });
}

export interface PlayerFigures {
  /** Up to four, for what the player is picked for. */
  key: Figure[];
  /** The rest by discipline, each figure once: none on top again. */
  groups: Array<{ title: string; figures: Figure[] }>;
}

/**
 * A player's career figures for their card: the few that matter most for
 * their role on top, the others under Batting, Bowling and Fielding where
 * they took part. Null for a player with no matches on OpenScorer.
 */
export function playerFigures(
  player: Pick<PoolPlayer, "role" | "stats">,
): PlayerFigures | null {
  const stats = player.stats;
  if (!stats || stats.matches === 0) return null;
  const lead = known(
    KEY_BY_ROLE[player.role ?? ""] ?? KEY_OTHERWISE,
    stats,
  ).slice(0, 4);
  const shown = new Set(lead.map(([id]) => id));
  return {
    key: lead.map(([, figure]) => figure),
    groups: GROUPS.filter((group) => group.played(stats))
      .map((group) => ({
        title: group.title,
        figures: known(group.figures, stats)
          .filter(([id]) => !shown.has(id))
          .map(([, figure]) => figure),
      }))
      .filter((group) => group.figures.length > 0),
  };
}

const ROLE_WORDS: Array<[role: string, one: string, many: string]> = [
  ["batter", "batter", "batters"],
  ["bowler", "bowler", "bowlers"],
  ["all_rounder", "all-rounder", "all-rounders"],
  ["wicket_keeper", "wicket-keeper", "wicket-keepers"],
];

/**
 * "2 batters · 1 bowler · 1 wicket-keeper · 2 others": what a squad is
 * made of, the most common role first; players of no role last.
 */
export function squadMix(
  players: ReadonlyArray<{ player: Pick<PoolPlayer, "role"> | null }>,
): string {
  const counts = new Map<string, number>();
  for (const { player } of players) {
    const role = player?.role ?? "";
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  const roles = ROLE_WORDS.filter(([role]) => counts.has(role))
    .map(([role, one, many]) => {
      const n = counts.get(role)!;
      return { n, text: `${n} ${n === 1 ? one : many}` };
    })
    .sort((a, b) => b.n - a.n);
  // "4 others" beside nothing else says nothing.
  const n = players.length;
  if (roles.length === 0 && n > 0) return n === 1 ? "1 player" : `${n} players`;
  const known = new Set(ROLE_WORDS.map(([role]) => role));
  const others = [...counts]
    .filter(([role]) => !known.has(role))
    .reduce((sum, [, n]) => sum + n, 0);
  return [
    ...roles.map((r) => r.text),
    ...(others > 0 ? [`${others} ${others === 1 ? "other" : "others"}`] : []),
  ].join(" · ");
}

/**
 * The team that went past one of `mine` on the player on the block, from
 * the lot as it was and as it is: null when nothing of theirs was beaten
 * (they still hold it, a new player came up, or their bid was taken back
 * with Undo and an older, lower one stands again).
 */
export function outbidBy(
  before: Pick<LiveLot, "seq" | "team_id" | "amount"> | null,
  after: Pick<LiveLot, "seq" | "team_id" | "amount"> | null,
  mine: readonly string[],
): string | null {
  if (!before || !after || before.seq !== after.seq) return null;
  if (!before.team_id || !mine.includes(before.team_id)) return null;
  if (!after.team_id || mine.includes(after.team_id)) return null;
  if ((after.amount ?? 0) <= (before.amount ?? 0)) return null;
  return after.team_id;
}

/** One step of getting an auction ready, as its checklist shows it. */
export interface SetupStep {
  key: "rules" | "teams" | "players" | "owners";
  label: string;
  /** What stands now, in a few words. */
  detail: string;
  done: boolean;
  /** Done, but worth a word: fewer players than the smallest squads need. */
  short?: boolean;
}

/**
 * What an organiser still has to do before the start: rules, at least two
 * teams, players in the pool and, where owners bid from their phones, an
 * owner for every team. `next` is the first step missing, with the words
 * of the button that leads to it; null when it is ready to run.
 */
export function setupSteps(
  auction: Pick<AuctionDoc, "rules" | "teams">,
  pool: Pick<PoolDoc, "players"> | null,
): {
  items: SetupStep[];
  next: { key: SetupStep["key"]; label: string } | null;
} {
  const { rules, teams } = auction;
  const players = pool?.players.length ?? 0;
  // Of fewer teams than it takes nobody knows yet how many there will be.
  const needed = teams.length < 2 ? 0 : teams.length * rules.min_squad;
  const have = players === 0 ? "None yet" : playersText(players);
  const owned = teams.filter((team) => team.owners.length > 0).length;
  const items: SetupStep[] = [
    {
      key: "rules",
      label: "Rules",
      detail: `${formatAmount(rules.purse, rules)} a team, squads of ${squadSize(rules)}`,
      done: true,
    },
    {
      key: "teams",
      label: "Teams",
      detail:
        teams.length >= 2
          ? `${teams.length} teams`
          : "At least two confirmed teams take part",
      done: teams.length >= 2,
    },
    {
      key: "players",
      label: "Players",
      detail:
        needed === 0
          ? have
          : `${have}: ${players >= needed ? "enough for" : `${needed} fill`} every team's smallest squad`,
      done: players > 0,
      short: players > 0 && players < needed,
    },
  ];
  if (rules.owner_bidding) {
    items.push({
      key: "owners",
      label: "Owners",
      detail: `${owned} of ${teams.length} teams have an owner signed in`,
      done: teams.length > 0 && owned === teams.length,
    });
  }
  const LEAD: Record<SetupStep["key"], string> = {
    rules: "Next: the rules",
    teams: "Next: choose teams",
    players: "Next: add players",
    owners: "Next: add owners",
  };
  const missing = items.find((item) => !item.done);
  return {
    items,
    next: missing ? { key: missing.key, label: LEAD[missing.key] } : null,
  };
}

/** "All-rounder · Right-hand bat · Marquee": what is known of a player. */
export function describePlayer(
  rules: Pick<AuctionRules, "categories">,
  player: Pick<
    PoolPlayer,
    "role" | "batting_hand" | "bowling_style" | "category_id"
  > | null,
): string {
  if (!player) return "";
  return [
    playingRoleLabel(player.role),
    playerDetailLine({
      batting_hand: player.batting_hand as never,
      bowling_style: player.bowling_style as never,
    }),
    categoryOf(rules, player.category_id)?.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Bid", "Placed before the auction", "Placed by the organiser". */
export function saleKindLabel(kind: SaleKind): string {
  if (kind === "pre") return "Placed before the auction";
  if (kind === "direct") return "Placed by the organiser";
  return "Bid";
}

/**
 * "Each bid adds 100 pts below 1,000 pts, and 250 pts from 1,000 pts":
 * how a bid goes up, in words.
 */
export function stepsText(
  rules: Pick<AuctionRules, "increments" | "unit" | "currency">,
): string {
  const [first, ...rest] = rules.increments;
  if (!first) return "";
  const amount = (n: number) => formatAmount(n, rules);
  if (rest.length === 0) return `Each bid adds ${amount(first.step)}`;
  const later = rest.map(
    (slab) => `${amount(slab.step)} from ${amount(slab.from)}`,
  );
  const tail =
    later.length === 1
      ? `and ${later[0]}`
      : `${later.slice(0, -1).join(", ")} and ${later.at(-1)}`;
  return `Each bid adds ${amount(first.step)} below ${amount(rest[0]!.from)}, ${tail}`;
}

/** "Unsold players can come back at 50 percent of their base price". */
export function unsoldText(
  rules: Pick<AuctionRules, "reoffer_unsold" | "reoffer_percent">,
): string {
  return rules.reoffer_unsold
    ? `Unsold players can come back at ${rules.reoffer_percent} percent of their base price`
    : "Unsold players do not come back";
}

/** Who enters the bids, and the clock where there is one. */
export function biddersText(
  rules: Pick<AuctionRules, "owner_bidding" | "timer_seconds">,
): string {
  if (!rules.owner_bidding) return "The auctioneer takes every bid";
  return `Owners bid from their own phones${rules.timer_seconds ? `, ${rules.timer_seconds} seconds a bid` : ""}`;
}

/** For whoever is about to finish: the teams with too few players; null when all have enough. */
export function shortSquads(
  teams: ReadonlyArray<{
    team: Pick<AuctionTeam, "name">;
    players: readonly unknown[];
  }>,
  { min_squad }: Pick<AuctionRules, "min_squad">,
): string | null {
  const names = teams
    .filter(({ players }) => players.length < min_squad)
    .map(({ team }) => team.name);
  if (names.length === 0) return null;
  const what =
    min_squad === 1 ? "no player yet" : `fewer than ${min_squad} players`;
  if (names.length === 1) return `${names[0]} has ${what}.`;
  const who =
    names.length > 3
      ? `${names.length} teams`
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${who} have ${what}.`;
}

/** "11 to 15", or "12" where every squad is of that size. */
export function squadSize({
  min_squad: min,
  max_squad: max,
}: AuctionRules): string {
  return min === max ? String(max) : `${min} to ${max}`;
}

/**
 * What the purse and the squad sizes mean for a team, for whoever sets them:
 * the most it can bid for its first player, keeping the lowest base price
 * for each other player it must still buy.
 */
export function affordText(rules: AuctionRules): string {
  const { purse, min_squad: min, max_squad: max } = rules;
  const amount = (n: number) => formatAmount(n, rules);
  const others = min - 1;
  const has = `Each team has ${amount(purse)} for ${min === max ? playersText(max) : `${min} to ${max} players`}.`;
  if (others === 0) return `${has} It can spend all of it on one player.`;
  const { max_bid } = standingOf(rules, { spent: 0, count: 0 });
  return `${has} The most it can bid for its first player is ${amount(max_bid)}: it keeps ${amount(floorPrice(rules))} for ${others === 1 ? "the other one" : `each of the ${others} others`} it still needs.`;
}

/** The rules in a few lines, as the organiser set them. */
export function ruleLines(rules: AuctionRules): string[] {
  const opening = standingOf(rules, { spent: 0, count: 0 });
  const others = Math.max(0, rules.min_squad - 1);
  const lines = [
    `Each team has ${formatAmount(rules.purse, rules)} for a squad of ${squadSize(rules)}`,
    `Bidding starts at ${formatAmount(rules.base_price, rules)}. ${stepsText(rules)}`,
  ];
  if (others > 0) {
    lines.push(
      `A team may bid up to ${formatAmount(opening.max_bid, rules)} for its first player: it keeps the lowest base price for ${others === 1 ? "the other one" : `each of the ${others} others`} it still needs`,
    );
  }
  for (const category of rules.categories) {
    lines.push(
      `${category.name}: from ${formatAmount(category.base_price, rules)}` +
        (category.max_per_team === null
          ? ""
          : `, at most ${category.max_per_team} a team`),
    );
  }
  lines.push(unsoldText(rules), biddersText(rules));
  return lines;
}
