import {
  sortBattingEntries,
  sortBowlingEntries,
  sortFieldingEntries,
  sortMvpEntries,
  type BattingLeaderboardEntry,
  type BattingSortOption,
  type BowlingLeaderboardEntry,
  type BowlingSortOption,
  type FieldingLeaderboardEntry,
  type FieldingSortOption,
  type LeaderboardData,
  type MvpLeaderboardEntry,
  type MvpSortOption,
} from "~/lib/leaderboard";

/** The figures and their order are the site's (`~/lib/leaderboard`); here is what is asked of them, and in which words. */

/** The club's tables: each is a file of its own, too. */
export const TABLE = { batting: "Batting", bowling: "Bowling", fielding: "Fielding", mvp: "Points" };

export interface Ranked {
  userId: string;
  name: string;
  avatar: string | null;
  /** Null: has not played enough for this ranking. */
  rank: number | null;
  figure: string;
  /** What is behind the figure. */
  note: string;
}

export interface Ranking {
  title: string;
  /** "from 30 balls", where one good ball must not lead. */
  from: string | null;
  rows: Ranked[];
  /** Those with less than that, best first, and the words over them. */
  below: Ranked[];
  belowTitle: string;
}

type Tab = "batting" | "bowling" | "fielding" | "mvp";
interface Bar { steps: number[]; unit: string }
interface Of<E> {
  figure: (e: E) => string | number;
  note: (e: E) => string;
  /** Who is in it at all; without: those whose figure is more than nothing. */
  has?: (e: E) => boolean;
  /** What the bar counts. */
  played?: (e: E) => number;
}
type Row = Omit<Ranked, "rank"> & { played: number };
interface Question { title: string; chip: string; tab: Tab; bar?: Bar; rows: (board: LeaderboardData) => Row[] }

const rowsOf = <E extends { userId: string; name: string; avatar: string | null }>(entries: E[], { figure, note, has, played }: Of<E>): Row[] =>
  entries
    .filter(has ?? ((e) => Number(figure(e)) > 0))
    .map((e) => ({ userId: e.userId, name: e.name, avatar: e.avatar, figure: String(figure(e)), note: note(e), played: played?.(e) ?? 0 }));

const bat = (title: string, chip: string, by: BattingSortOption, of: Of<BattingLeaderboardEntry>, bar?: Bar): Question => ({ title, chip, tab: "batting", bar, rows: (b) => rowsOf(sortBattingEntries(b.batting, by), of) });
const bowl = (title: string, chip: string, by: BowlingSortOption, of: Of<BowlingLeaderboardEntry>, bar?: Bar): Question => ({ title, chip, tab: "bowling", bar, rows: (b) => rowsOf(sortBowlingEntries(b.bowling, by), of) });
const field = (title: string, chip: string, by: FieldingSortOption, of: Of<FieldingLeaderboardEntry>): Question => ({ title, chip, tab: "fielding", rows: (b) => rowsOf(sortFieldingEntries(b.fielding, by), of) });
const points = (title: string, chip: string, by: MvpSortOption, of: Of<MvpLeaderboardEntry>): Question => ({ title, chip, tab: "mvp", rows: (b) => rowsOf(sortMvpEntries(b.mvp, by), of) });

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const facts = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ");
const runs = (n: number) => count(n, "run");
const wickets = (n: number) => count(n, "wicket");
const innings = (n: number) => count(n, "innings", "innings");
const matches = (n: number) => count(n, "match", "matches");

const runsIn = (b: BattingLeaderboardEntry) => `${runs(b.runs)} in ${innings(b.innings)}`;
const spells = (w: BowlingLeaderboardEntry) => facts(`${w.overs} overs`, `economy ${w.economyDisplay}`);
const best = (w: BowlingLeaderboardEntry) => facts(`best ${w.bestBowling.display}`, wickets(w.wickets));

const BALLS: Bar = { steps: [300, 120, 60, 30, 12], unit: "balls" };
const OVERS: Bar = { steps: [50, 20, 10, 5, 2], unit: "overs" };
const INNINGS: Bar = { steps: [10, 5, 3], unit: "innings" };
const overs = (w: BowlingLeaderboardEntry) => w.balls / 6;

/** By the name a link gives them (`?by=runs`), in the order people look for them. */
export const QUESTIONS = {
  runs: bat("Most runs", "Runs", "runs", { figure: (b) => b.runs, note: (b) => facts(innings(b.innings), b.average !== null && `average ${b.averageDisplay}`) }),
  wickets: bowl("Most wickets", "Wickets", "wickets", { figure: (w) => w.wickets, note: spells }),
  valuable: points("Most valuable", "Most valuable", "totalPoints", {
    figure: (m) => m.totalPoints,
    note: (m) => {
      const out = m.catches + m.stumpings + m.runOuts;
      return facts(m.runs > 0 && runs(m.runs), m.wickets > 0 && wickets(m.wickets), out > 0 && count(out, "dismissal"));
    },
  }),
  sixes: bat("Most sixes", "Sixes", "sixes", { figure: (b) => b.sixes, note: runsIn }),
  highest: bat("Highest score", "Highest score", "highestScore", {
    figure: (b) => b.highestScoreDisplay,
    has: (b) => b.highestScore > 0,
    note: (b) => facts(b.highestScoreBalls ? count(b.highestScoreBalls, "ball") : innings(b.innings), Boolean(b.highestScoreFours) && count(b.highestScoreFours!, "four"), Boolean(b.highestScoreSixes) && count(b.highestScoreSixes!, "six", "sixes")),
  }),
  figures: bowl("Best bowling", "Best bowling", "bestBowling", {
    figure: (w) => w.bestBowling.display,
    has: (w) => w.bestBowling.wickets > 0,
    note: (w) => facts(`${w.bestBowling.overs} overs`, `economy ${w.bestBowling.economy}`),
  }),
  average: bat("Batting average", "Batting average", "average", {
    figure: (b) => b.averageDisplay,
    has: (b) => b.average !== null || b.runs > 0,
    note: (b) => facts(runs(b.runs), b.average === null ? "never out" : `out ${count(b.innings - b.notOuts, "time")}`),
    played: (b) => b.innings,
  }, INNINGS),
  strikerate: bat("Strike rate", "Strike rate", "strikeRate", { figure: (b) => b.strikeRateDisplay, note: (b) => `${runs(b.runs)} off ${count(b.balls, "ball")}`, played: (b) => b.balls }, BALLS),
  economy: bowl("Economy", "Economy", "economy", { figure: (w) => w.economyDisplay, has: (w) => w.balls > 0, note: (w) => `${runs(w.runsConceded)} in ${w.overs} overs`, played: overs }, OVERS),
  fielding: field("Catches and dismissals", "Fielding", "totalDismissals", {
    figure: (f) => f.totalDismissals,
    note: (f) => facts(f.catches > 0 && count(f.catches, "catch", "catches"), f.stumpings > 0 && count(f.stumpings, "stumping"), f.runOuts > 0 && count(f.runOuts, "run out")),
  }),
  fours: bat("Most fours", "Fours", "fours", { figure: (b) => b.fours, note: runsIn }),
  fifties: bat("Most fifties", "Fifties", "fifties", { figure: (b) => b.fifties, note: (b) => facts(`highest ${b.highestScoreDisplay}`, runs(b.runs)) }),
  hundreds: bat("Most hundreds", "Hundreds", "centuries", { figure: (b) => b.centuries, note: (b) => facts(`highest ${b.highestScoreDisplay}`, runs(b.runs)) }),
  bowlingaverage: bowl("Bowling average", "Bowling average", "average", { figure: (w) => w.averageDisplay, has: (w) => w.average !== null, note: (w) => `${runs(w.runsConceded)} for ${wickets(w.wickets)}`, played: overs }, OVERS),
  maidens: bowl("Most maidens", "Maidens", "maidens", { figure: (w) => w.maidens, note: spells }),
  threes: bowl("Three-wicket hauls", "Three wickets", "threeWickets", { figure: (w) => w.threeWickets, note: best }),
  fives: bowl("Five-wicket hauls", "Five wickets", "fiveWickets", { figure: (w) => w.fiveWickets, note: best }),
  catches: field("Most catches", "Catches", "catches", { figure: (f) => f.catches, note: (f) => matches(f.matches) }),
  stumpings: field("Most stumpings", "Stumpings", "stumpings", { figure: (f) => f.stumpings, note: (f) => matches(f.matches) }),
  runouts: field("Most run outs", "Run outs", "runOuts", { figure: (f) => f.runOuts, note: (f) => matches(f.matches) }),
  faced: bat("Most balls faced", "Balls faced", "balls", { figure: (b) => b.balls, note: runsIn }),
  bowled: bowl("Most overs bowled", "Overs bowled", "balls", { figure: (w) => w.overs, note: (w) => facts(wickets(w.wickets), `economy ${w.economyDisplay}`) }),
  batpoints: points("Points for batting", "Batting points", "battingPoints", { figure: (m) => m.battingPoints, note: (m) => runs(m.runs) }),
  ballpoints: points("Points for bowling", "Bowling points", "bowlingPoints", { figure: (m) => m.bowlingPoints, note: (m) => wickets(m.wickets) }),
  fieldpoints: points("Points for fielding", "Fielding points", "fieldingPoints", { figure: (m) => m.fieldingPoints, note: (m) => count(m.catches + m.stumpings + m.runOuts, "dismissal") }),
} satisfies Record<string, Question>;

export type By = keyof typeof QUESTIONS;

const ALL = Object.keys(QUESTIONS) as By[];

/** With a card of their own; the rest are a tap away under them. */
export const CARDS: readonly By[] = ALL.slice(0, ALL.indexOf("fours"));

/** The best three of a long season are not those with one good over: the bar rises while ten players clear it. */
const ENOUGH = 10;
const least = (rows: Row[], { steps }: Bar): number => steps.find((n) => rows.filter((r) => r.played >= n).length >= ENOUGH) ?? steps.at(-1)!;

export function rankingOf(board: LeaderboardData, by: By): Ranking {
  const { title, bar, rows } = QUESTIONS[by] as Question;
  const all = rows(board);
  const min = bar ? least(all, bar) : 0;
  const enough = all.filter((r) => r.played >= min);
  let rank = 0;
  return {
    title,
    from: bar ? `from ${min} ${bar.unit}` : null,
    // The same figure is the same place.
    rows: enough.map(({ played: _, ...r }, i) => ({ ...r, rank: r.figure === enough[i - 1]?.figure ? rank : (rank = i + 1) })),
    below: all.filter((r) => r.played < min).map(({ played: _, ...r }) => ({ ...r, rank: null })),
    belowTitle: bar ? `Fewer than ${min} ${bar.unit}` : "",
  };
}

/** What somebody leads in, in order. */
export const answered = (board: LeaderboardData): By[] => ALL.filter((by) => rankingOf(board, by).rows.length > 0);

export interface PlaysFor { name: string; logo_url: string | null }

/**
 * Each player's team in a tournament. Listed by two of them, it is not known
 * for which they made their runs; nor by one they joined after its last day.
 */
export function teamsOfPlayers(teams: readonly (PlaysFor & { roster?: { user_id: string; created_at?: string | null }[] | null })[], lastDay?: string | null): Record<string, PlaysFor> {
  const found = new Map<string, PlaysFor | null>();
  for (const { name, logo_url, roster } of teams) {
    for (const { user_id, created_at } of roster ?? []) {
      if (lastDay && created_at && created_at.slice(0, 10) > lastDay.slice(0, 10)) continue;
      found.set(user_id, found.has(user_id) ? null : { name, logo_url });
    }
  }
  return Object.fromEntries([...found].filter((e): e is [string, PlaysFor] => e[1] !== null));
}

/** One sentence for who cannot see the row. */
export const readRow = (row: Ranked, team?: PlaysFor, mine = false): string =>
  `${row.rank ? `${row.rank}. ` : ""}${[row.name, mine && "you", team?.name].filter(Boolean).join(", ")}: ${row.figure}, ${row.note.split(" · ").join(", ")}`;
