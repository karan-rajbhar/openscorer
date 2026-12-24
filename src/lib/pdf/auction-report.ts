import "server-only";
import { amountsAlike, formatAmount, playersText } from "~/lib/auction/format";
import type { AuctionReport, ReportTeam, ReportTrade, ReportUnsold } from "~/lib/auction/report";
import { shortDate, timeOfDay } from "~/lib/dates";
import { fileName } from "~/lib/file-name";
import { drawPdf, type Item, type Pdf, type Section, type Strip } from "./flow";
import { INK } from "./ink";
import { masthead, type Head } from "./masthead";
import type { Paper } from "./paper";
import { crest, grid, HEAD, quiet, row, stack, strong, totals } from "./parts";

export interface AuctionReportOptions {
  /** The auction's board: what the code opens. */
  url: string;
  /** The zone its days are said in. */
  zone: string;
  /** The club the tournament belongs to. */
  club?: string | null;
  /** The teams' logos as PNGs, in the order of the teams. */
  logos?: readonly (Buffer | null)[];
  now?: Date;
}

/** An auction on paper: what every team spent and has, the biggest buys, each squad, who went unsold and the trades. */
export async function auctionReportPdf(report: AuctionReport, { url, zone, club, logos = [], now = new Date() }: AuctionReportOptions): Promise<Pdf & { name: string }> {
  const day = shortDate(now, zone);
  const { name, teams, waiting } = report;
  const isOver = report.status === "finished";
  const head: Head = {
    kind: "Auction results",
    title: name,
    facts: [
      [club, isOver && `Results as of ${day}`].filter(Boolean).join(" · "),
      isOver ? "" : `Still open: this is where it stood at ${timeOfDay(now, zone)} on ${day}${waiting > 0 ? `, with ${playersText(waiting)} to come` : ""}.`,
      `Each team ${isOver ? "had" : "has"} ${formatAmount(report.purse, report.style)} to spend.`,
    ],
    url,
    scan: "Scan for the auction board",
  };
  const pdf = await drawPdf(`${name} auction results`, (paper) => {
    const amounts = amountsOf(paper, report);
    const squads = teams.map((team, i) => squad(paper, team, logos[i], amounts));
    return {
      about: `${name} · Auction results · ${day}`,
      sections: [
        { items: [masthead(paper, head)] },
        {
          items: [
            totals(paper, [["Teams", `${teams.length}`], ["Players sold", `${report.sold}`], ["Unsold", `${report.unsold.length}`], ["Total spent", amounts.say(report.total_spent)]]),
            halves([purses(paper, report, amounts)], report.top_buys.length > 0 ? [biggest(paper, report, amounts)] : []),
          ],
        },
        // Two squads beside each other: a name, a word and a price need no more than half a page.
        ...squads.flatMap((one, i): Section[] => (i % 2 ? [] : [{ items: [halves(one, squads[i + 1] ?? [])] }])),
        ...(report.unsold.length > 0 ? [{ items: [unsold(paper, report.unsold)], fills: "any page" as const }] : []),
        ...(report.trades.length > 0 ? [{ items: [trades(paper, report.trades, zone, amounts)], fills: "any page" as const }] : []),
      ],
    };
  });
  return { ...pdf, name: fileName(`${name} auction results, ${day}`) };
}

const halves = (...columns: [Item[], Item[]]): Item => ({ columns, shares: [1, 1] });

/** How amounts are written, and what the widest one in a table needs: they stand under each other in all the squads. */
interface Amounts { say: (amount: number) => string; w: number }

function amountsOf(paper: Paper, { style, teams, total_spent }: AuctionReport): Amounts {
  const all = teams.flatMap((t) => [t.spent, t.left, ...t.rows.map((r) => r.price)]);
  const say = amountsAlike([total_spent, ...all], style);
  return { say, w: Math.max(...all.map((n) => paper.widthOf(say(n), PRICE))) + 0.1 };
}
const PRICE = { size: 8.5, weight: "bold" } as const;

function purses(paper: Paper, { teams }: AuctionReport, { say, w }: Amounts): Strip {
  const tr = grid(paper, [{ weight: "semibold" }, { w: 26, align: "right" }, { w, align: "right", ...PRICE }, { w, align: "right" }]);
  return {
    head: tr([strong("Teams"), ...["Players", "Spent", "Left"].map((h) => quiet(h))], HEAD),
    rows: teams.map((t) => tr([t.team.name, `${t.count}`, say(t.spent), say(t.left)], { pad: 1.5 })),
  };
}

function biggest(paper: Paper, { top_buys }: AuctionReport, { say, w }: Amounts): Strip {
  const tr = grid(paper, [{ w: 7, size: 7, colour: INK.mutedText }, { share: 5, weight: "semibold" }, { share: 4, size: 7, colour: INK.mutedText }, { w, align: "right", ...PRICE }]);
  return {
    head: tr([{ cell: strong("Biggest buys"), over: 3 }, quiet("Price")], HEAD),
    rows: top_buys.map((buy, i) => tr([`${i + 1}`, buy.name, buy.team, say(buy.price)], { pad: 1.5 })),
  };
}

/** One team: who, for how much, and what it has left. */
function squad(paper: Paper, { team, rows, count, spent, left, paid_in_trades: paid }: ReportTeam, logo: Buffer | null | undefined, { say, w }: Amounts): Strip[] {
  const tr = grid(paper, [{ w: 10, size: 7, colour: INK.mutedText }, { share: 5, weight: "semibold" }, { share: 4, size: 7, colour: INK.mutedText }, { w, align: "right", ...PRICE }]);
  const note = grid(paper, [{ size: 7, colour: INK.mutedText }]);
  const titled = (words: string) => ({ cell: row([[crest(paper, { name: team.name, shortName: team.short_name, logo }, 17), 17], [paper.text([strong(team.name), quiet(words)])]], 5), over: 3 });
  const amount = say(Math.abs(paid));
  return [{
    head: tr([titled(` ${playersText(count)}`), quiet("Price")], HEAD),
    again: tr([titled(", continued"), quiet("Price")], HEAD),
    rows: [
      ...(count > 0 ? [] : [note(["No players yet."])]),
      // Nearly everyone was bid for: only another way to join is said.
      ...rows.map((r, i) => tr([`${i + 1}`, r.name, [r.role, r.category, r.kind === "bid" ? null : r.joined].filter(Boolean).join(" · "), say(r.price)])),
      tr([{ cell: [strong("Spent"), quiet(`, ${say(left)} left`)], over: 3 }, say(spent)], { ...HEAD, ground: INK.soft }),
      ...(paid === 0 ? [] : [note([paid > 0 ? `Spent includes ${amount} paid to other teams in trades.` : `Spent is less the ${amount} received from other teams in trades.`], { line: false, pad: 2 })]),
    ],
    last: 4,
  }];
}

function unsold(paper: Paper, all: readonly ReportUnsold[]): Strip {
  const tr = grid(paper, [{}]);
  return {
    head: tr([[strong("Unsold"), quiet(` ${playersText(all.length)}`)]], HEAD),
    again: tr([strong("Unsold")], HEAD),
    rows: all.map(({ name, rounds }) => tr([[name, quiet(rounds > 1 ? ` brought up ${rounds}\u00a0times` : "")]])),
    across: 3,
  };
}

/** Who changed teams after the bidding, and what was paid: each trade in one piece, its day and note beside its first line. */
function trades(paper: Paper, all: readonly ReportTrade[], zone: string, { say, w }: Amounts): Strip {
  const tr = grid(paper, [{ w: 10, size: 7, colour: INK.mutedText }, { share: 11, weight: "semibold" }, { share: 9 }, { share: 9 }, { share: 15, size: 7, colour: INK.mutedText }, { w: Math.max(w, 34), align: "right", ...PRICE }]);
  const heads = ["From", "To", "", "Payment"].map((h) => quiet(h));
  return {
    head: tr([{ cell: [strong("Trades"), quiet(` ${all.length} ${all.length === 1 ? "trade" : "trades"}`)], over: 2 }, ...heads], HEAD),
    again: tr([{ cell: strong("Trades"), over: 2 }, ...heads], HEAD),
    rows: all.map(({ at, note, lines }, i) => stack(lines.map((line, j) => tr([
      j === 0 ? `${i + 1}` : "",
      line.kind === "player" ? line.name : "Payment",
      line.from,
      line.to,
      j === 0 ? [shortDate(at, zone), note].filter(Boolean).join(" · ") : "",
      line.kind === "payment" ? say(line.amount) : "",
    ], { line: j === lines.length - 1 })))),
  };
}
