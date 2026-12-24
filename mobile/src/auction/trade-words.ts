import { emptyResults } from "~/lib/auction/engine";
import { auctionMessage } from "~/lib/auction/errors";
import { typedAmount } from "~/lib/auction/format";
import { buildAuctionReport } from "~/lib/auction/report";
import { isAmount, teamTotals } from "~/lib/auction/rules";
import { summarise, type AuctionSummary, type TeamSummary } from "~/lib/auction/summary";
import { MAX_TRADE_PLAYERS, overLimit, tradeIn, type TradeInput } from "~/lib/auction/trade";
import { AuctionRefusal, type AuctionTeam, type LiveTeam, type ResultsDoc } from "~/lib/auction/types";
import type { LiveAuction } from "./use-live-auction";
import { amountOf } from "./words";

/** A trade between two teams, in words and sums. No phone code: tested in `src/lib/app-auction`. */

/** As it is put together. */
export interface Trading {
  a: string;
  b: string;
  /** Who is to go, by the team they would leave: one whom somebody else has moved meanwhile must not be sent on from where they are now. */
  out: Readonly<Record<string, readonly string[]>>;
  /** The team that pays on top; "" for none. */
  payer: string;
  typed: string;
  note: string;
}

export interface Deal {
  /** What is sent. */
  input: TradeInput;
  /** What is still to be chosen, for the button; null: it can be looked over. */
  missing: string | null;
  /** Why it cannot be, by the count the server goes by. */
  no: string[];
  /** The trade as whoever records it reads it once more. */
  lines: string[];
  /** The two teams as it leaves them; null where it is no trade at all. */
  after: AuctionSummary | null;
  /** The auction's results with it in them. */
  next: ResultsDoc | null;
}

type Of = Pick<LiveAuction, "auction" | "pool" | "results" | "sum">;

const namesOf = ({ players }: TeamSummary, ids: readonly string[]) => players.filter((p) => ids.includes(p.id)).map((p) => p.name).join(", ") || "nobody";

/** What is wrong with a team as the trade leaves it. The server says only that a team is full, and not which. */
function tooMuch({ auction: { rules } }: Of, after: ResultsDoc, { id, name }: AuctionTeam): string | null {
  const [{ count, spent, cats }] = teamTotals(after, [id]) as [LiveTeam];
  switch (overLimit(rules, after, id)) {
    case "squad_full": return `${name} would have ${count} players. The most is ${rules.max_squad}`;
    case "purse_exceeded": return `${name} would be ${amountOf(spent - rules.purse, rules)} short`;
    case "category_full": {
      const full = rules.categories.find((c) => (cats[c.id] ?? 0) > (c.max_per_team ?? Infinity))!;
      return `${name} would have ${cats[full.id]} in ${full.name}. The most is ${full.max_per_team}`;
    }
    default: return null;
  }
}

/** Both teams are in the auction: the page asks for no trade before it has two. */
export function dealOf(now: Of, { a, b, out, payer, typed, note }: Trading): Deal {
  const { auction, pool, results, sum } = now;
  const [one, two] = [a, b].map((id) => sum.teams.find((t) => t.team.id === id)!) as [TeamSummary, TeamSummary];
  const side = ({ team: { id }, players }: TeamSummary) => ({ team_id: id, player_ids: players.filter((p) => out[id]?.includes(p.id)).map((p) => p.id) });
  const amount = payer ? typedAmount(typed) : 0;
  const paid = isAmount(amount) ? amount : 0;
  const input = { a: side(one), b: side(two), a_pays_b: payer === b ? -paid : paid, note: note.trim() || null };
  const goes = input.a.player_ids.length + input.b.player_ids.length > 0;
  const missing = payer && !paid ? "Enter the amount" : goes || paid ? null : "Choose players or a payment";

  const [from, to] = payer === b ? [two, one] : [one, two];
  const lines = [
    ...(goes ? [one, two].map((t, i) => `${t.team.name} gives ${namesOf(t, (i ? input.b : input.a).player_ids)}`) : []),
    ...(paid ? [goes ? `${from.team.name} also pays ${amountOf(paid, auction.rules)}` : `${from.team.name} pays ${to.team.name} ${amountOf(paid, auction.rules)}`] : []),
  ];
  if (missing) return { input, missing, no: [], lines, after: null, next: null };
  try {
    const before = results ?? emptyResults(auction.id);
    // Its own number for an id, until the server's is here: two of them can stand in the list.
    const next = tradeIn(auction.teams.map((t) => t.id), before, input, { id: `${before.trades.length}`, by: null, at: "" });
    const no = [one.team, two.team].map((team) => tooMuch(now, next, team)).filter((l) => l !== null);
    return { input, missing, no, lines, after: summarise({ ...auction, teams: [one.team, two.team] }, pool, next, null), next };
  } catch (err) {
    if (!(err instanceof AuctionRefusal)) throw err;
    return { input, missing, no: [err.code === "too_many_players" ? `At most ${MAX_TRADE_PLAYERS} players of a team go in one trade` : auctionMessage(err.code)], lines, after: null, next: null };
  }
}

/** One and the same trade, for its request id: the note may be mended between two tries. */
export const dealKey = (id: string, { a, b, a_pays_b }: TradeInput): string => JSON.stringify([id, a, b, a_pays_b]);

/** Why no trade can be recorded just now; null when one can. Unlike the other changes by hand it is open after the end too. */
export function tradeWaits({ live, line, sum }: Pick<LiveAuction, "live" | "line" | "sum">): string | null {
  if (line === "none") return "No connection just now";
  if (!live) return auctionMessage("not_started");
  if (live.lot) return auctionMessage("lot_open");
  return sum.sold === 0 ? "Nobody is in a team yet" : null;
}

/** What has been recorded, the latest first. */
export function tradesSoFar(now: Pick<LiveAuction, "auction" | "pool" | "results" | "live">): { id: string; title: string; note: string }[] {
  const trades = buildAuctionReport(now)?.trades ?? [];
  return trades.filter((t) => t.lines.length > 0).map(({ id, lines, note }) => {
    const said = lines.map((l) => (l.kind === "player" ? `${l.name} to ${l.to}` : `${l.from} paid ${amountOf(l.amount, now.auction.rules)}`));
    const { from, to } = lines[0]!;
    return { id, title: [from, to].sort().join(" and "), note: [...said, note].filter(Boolean).join(" · ") };
  }).reverse();
}
