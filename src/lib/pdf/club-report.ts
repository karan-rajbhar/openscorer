import "server-only";
import { tabTable, type StatsTab, type TabTable } from "~/lib/club-stats-export";
import { shortDate } from "~/lib/dates";
import type { ClubStatsExport } from "~/lib/firebase/club-stats-data";
import { fileName } from "./file-name";
import { drawPdf, type Pdf, type Section, type Strip } from "./flow";
import { INK } from "./ink";
import { masthead, type Head } from "./masthead";
import type { Block, Paper } from "./paper";
import { grid, HEAD, inset, quiet, stack, strong } from "./parts";

export interface ClubReportOptions {
  /** The club's page: what the code opens. */
  url: string;
  /** The zone its day is said in. */
  zone: string;
  /** One leaderboard alone; without it, all that is known. */
  tab?: StatsTab | null;
  /** The club's logo as a PNG. */
  logo?: Buffer | null;
  now?: Date;
}

/** A club's statistics on paper: what it has done, its records and everyone's points, then a table for each thing players do. */
export async function clubReportPdf(stats: ClubStatsExport, { url, zone, tab, logo, now = new Date() }: ClubReportOptions): Promise<Pdf & { name: string }> {
  const { club, data, matches } = stats;
  const day = shortDate(now, zone);
  const only = tab ? tableOf(data, tab) : null;
  const about = only ? only.label.toLowerCase() : "statistics";
  const head: Head = {
    kind: "Club statistics",
    title: club.name,
    side: { name: club.name, shortName: club.short_name, logo },
    facts: [
      only ? `${only.label}, ${only.rankedBy.toLowerCase()} · ${counted(matches, "match", "matches")} · ${day}` : `Statistics and records · ${day}`,
      "Every match the club has hosted counts. Players from outside teams are left out.",
    ],
    url,
    scan: "Scan for the club's page",
  };
  const pdf = await drawPdf(`${club.name} ${about}`, (paper) => ({
    about: `${club.name} · Club ${about} · ${day}`,
    sections: [{ items: [masthead(paper, head)] }, ...(tab && only ? oneTable(paper, tab, only) : everything(paper, stats))],
  }));
  return { ...pdf, name: fileName(`${club.name} ${about}, ${day}`) };
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const nothing = (paper: Paper, words: string): Section => ({ items: [inset(paper, paper.text(quiet(words, 8.5)), { pad: [12, 10], ground: INK.muted, radius: 7 })] });

type Table = TabTable<{ userId: string; name: string }>;
const tableOf = (data: ClubStatsExport["data"], tab: StatsTab): Table => tabTable(data, tab);

function oneTable(paper: Paper, tab: StatsTab, table: Table): Section[] {
  return table.rows.length > 0 ? [{ items: [ranking(paper, table, tab === "fielding")] }] : [nothing(paper, `No ${table.label.toLowerCase()} statistics yet. They appear once the club plays matches.`)];
}

/** What each table says when all of them stand together: how many matches is with the points. */
const TABLES: Record<StatsTab, readonly string[]> = {
  mvp: ["M", "Bat", "Bowl", "Field", "Pts"],
  batting: ["Inn", "NO", "R", "B", "HS", "Avg", "SR", "4s", "6s", "50", "100"],
  bowling: ["Inn", "O", "Mdn", "R", "W", "BBI", "Avg", "Econ", "3w", "5w"],
  fielding: ["Ct", "St", "RO", "Total"],
};

function everything(paper: Paper, stats: ClubStatsExport): Section[] {
  if (stats.rows.length === 0) return [nothing(paper, "No statistics yet. Runs, wickets and records appear once the club plays matches.")];
  /** A leaderboard as all of them stand here: everyone in the order of the points and with that rank. */
  const inOrder = (tab: StatsTab): Table => {
    const table = tableOf(stats.data, tab);
    const entries = new Map(table.rows.map(({ entry }) => [entry.userId, entry]));
    return {
      ...table,
      columns: table.columns.filter((column) => TABLES[tab].includes(column.short)),
      rows: stats.rows.flatMap(({ rank, userId }) => (entries.has(userId) ? [{ rank, entry: entries.get(userId)! }] : [])),
    };
  };
  const [points, ...others] = (["mvp", "batting", "bowling", "fielding"] as const).map((tab) => ({ tab, table: inOrder(tab) })).filter(({ table }) => table.rows.length > 0);
  return [
    {
      items: [
        totals(paper, stats),
        records(paper, stats.data.highlights),
        ranking(paper, points!.table, true),
        paper.text(quiet("Points for batting, bowling and fielding, added together. Players level on points share a rank. The tables that follow are in the same order.")),
      ],
    },
    ...others.map(({ tab, table }) => ({ items: [ranking(paper, table, tab === "fielding")] })),
  ];
}

function totals(paper: Paper, { rows, matches }: ClubStatsExport): Block {
  const all = [
    ["Matches", matches],
    ["Players", rows.length],
    ["Runs scored", rows.reduce((n, r) => n + (r.batting?.runs ?? 0), 0)],
    ["Wickets taken", rows.reduce((n, r) => n + (r.bowling?.wickets ?? 0), 0)],
  ] as const;
  const tr = grid(paper, all.map(() => ({})));
  const tiles = all.map(([label, n]) => stack([paper.text(quiet(label, 7.5)), paper.text({ text: n.toLocaleString("en-IN"), size: 18, weight: "bold" })]));
  return inset(paper, tr(tiles, { line: false, pad: 0 }), { pad: [7, 9], line: INK.input, radius: 10 });
}

/** Who holds what: batting on the left, bowling and fielding on the right. */
function records(paper: Paper, { orangeCap, highestScore, mostSixes, purpleCap, bestBowling, topFielder }: ClubStatsExport["data"]["highlights"]): Strip {
  const half = [{ w: 54, size: 7, colour: INK.mutedText }, { weight: "semibold" }, { w: 30, weight: "bold", size: 9.5, align: "right" }, { w: 52, size: 7, colour: INK.mutedText }] as const;
  const tr = grid(paper, [...half, { w: 4 }, ...half]);
  type Holder = { name: string } | null;
  const said = <H extends Holder>(label: string, holder: H, of: (holder: NonNullable<H>) => readonly [string | number, string]) => {
    if (!holder) return [label, null, "–", null];
    const [figure, detail] = of(holder);
    return [label, holder.name, `${figure}`, detail];
  };
  return {
    head: tr([{ cell: strong("Records"), over: 9 }], HEAD),
    rows: [
      [
        said("Most runs", orangeCap, (e) => [e.runs, `in ${e.innings} innings`]),
        said("Most wickets", purpleCap, (e) => [e.wickets, `in ${e.overs} overs`]),
      ],
      [
        said("Highest score", highestScore, (e) => [e.highestScoreDisplay, e.highestScoreBalls ? `off ${counted(e.highestScoreBalls, "ball", "balls")}` : ""]),
        said("Best bowling", bestBowling, (e) => [e.bestBowling.display, e.bestBowling.overs ? `in ${e.bestBowling.overs} overs` : ""]),
      ],
      [
        said("Most sixes", mostSixes, (e) => [e.sixes, `in ${e.innings} innings`]),
        said("Top fielder", topFielder, (e) => [e.totalDismissals, e.totalDismissals === 1 ? "dismissal" : "dismissals"]),
      ],
    ].map(([bat, ball]) => tr([...bat!, null, ...ball!], { pad: 1.5 })),
  };
}

/** A leaderboard: rank, player and figures. With few columns it runs in two, so that the figures stand beside the names. */
function ranking(paper: Paper, { label, columns, rows }: Table, isNarrow: boolean): Strip {
  const look = { size: 8.5, weight: "bold" } as const;
  const figures = rows.map(({ entry }) => columns.map((c) => `${c.value(entry)}`.replace("—", "–")));
  /** What the longest figure of a column needs, or its head. */
  const room = columns.map((c, i) => Math.max(paper.widthOf(c.short, { size: 7 }), paper.widthOf("0".repeat(Math.max(...figures.map((f) => f[i]!.length))), look)) + 1);
  const tr = grid(paper, [
    { w: 14, size: 7, colour: INK.mutedText },
    { weight: "semibold", ...(!isNarrow && { w: 160 }) },
    ...columns.map((c, i) => ({ w: room[i]!, ...(!isNarrow && { share: 1 }), align: "right" as const, ...(c.strong && look) })),
  ]);
  const heads = columns.map((c) => quiet(c.short));
  return {
    head: tr([{ cell: [strong(label), quiet(` ${counted(rows.length, "player", "players")}`)], over: 2 }, ...heads], HEAD),
    again: tr([{ cell: strong(label), over: 2 }, ...heads], HEAD),
    rows: rows.map(({ rank, entry }, i) => tr([`${rank}`, entry.name, ...figures[i]!])),
    across: isNarrow ? 2 : 1,
  };
}
