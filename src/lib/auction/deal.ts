import { emptyResults } from "./engine";
import { auctionMessage } from "./errors";
import { amountOf, typedAmount } from "./format";
import { isAmount } from "./rules";
import { summarise, type AuctionSummary, type TeamSummary } from "./summary";
import { MAX_TRADE_PLAYERS, tooMuch, tradeIn, type TradeInput } from "./trade";
import {
  AuctionRefusal,
  type AuctionDoc,
  type PoolDoc,
  type ResultsDoc,
} from "./types";

/** A trade between two teams as it is put together, in words and sums: the same on the website and in the app. */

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

interface Now {
  auction: AuctionDoc;
  pool: PoolDoc | null;
  results: ResultsDoc | null;
  sum: AuctionSummary;
}

const namesOf = ({ players }: TeamSummary, ids: readonly string[]) =>
  players
    .filter((p) => ids.includes(p.id))
    .map((p) => p.name)
    .join(", ") || "nobody";

/** Both teams are in the auction: a screen asks for no trade before it has two. */
export function dealOf(
  { auction, pool, results, sum }: Now,
  { a, b, out, payer, typed, note }: Trading,
): Deal {
  const { rules, teams } = auction;
  const [one, two] = [a, b].map(
    (id) => sum.teams.find((t) => t.team.id === id)!,
  ) as [TeamSummary, TeamSummary];
  const side = ({ team: { id }, players }: TeamSummary) => ({
    team_id: id,
    player_ids: players.filter((p) => out[id]?.includes(p.id)).map((p) => p.id),
  });
  const amount = payer ? typedAmount(typed) : 0;
  const paid = isAmount(amount) ? amount : 0;
  const input = {
    a: side(one),
    b: side(two),
    a_pays_b: payer === b ? -paid : paid,
    note: note.trim() || null,
  };
  const goes = input.a.player_ids.length + input.b.player_ids.length > 0;
  const nothing = goes || paid ? null : "Choose players or a payment";
  const missing = payer && !paid ? "Enter the amount" : nothing;

  const [from, to] = payer === b ? [two, one] : [one, two];
  const pays = goes
    ? `${from.team.name} also pays`
    : `${from.team.name} pays ${to.team.name}`;
  const lines = [
    ...(goes
      ? [
          `${one.team.name} gives ${namesOf(one, input.a.player_ids)}`,
          `${two.team.name} gives ${namesOf(two, input.b.player_ids)}`,
        ]
      : []),
    ...(paid ? [`${pays} ${amountOf(paid, rules)}`] : []),
  ];
  const none = { input, missing, lines, after: null, next: null };
  if (missing) return { ...none, no: [] };
  try {
    const before = results ?? emptyResults(auction.id);
    const ids = teams.map((t) => t.id);
    // Its own number for an id, until the server's is here: two of them can stand in the list.
    const meta = { id: `${before.trades.length}`, by: null, at: "" };
    const next = tradeIn(ids, before, input, meta);
    const both = { ...auction, teams: [one.team, two.team] };
    const after = summarise(both, pool, next, null);
    return { ...none, no: tooMuch(auction, next), after, next };
  } catch (err) {
    if (!(err instanceof AuctionRefusal)) throw err;
    const why =
      err.code === "too_many_players"
        ? `At most ${MAX_TRADE_PLAYERS} players of a team go in one trade`
        : auctionMessage(err.code);
    return { ...none, no: [why] };
  }
}

/** One and the same trade, for its request id: the note may be mended between two tries. */
export const dealKey = (id: string, { a, b, a_pays_b }: TradeInput): string =>
  JSON.stringify([id, a, b, a_pays_b]);
