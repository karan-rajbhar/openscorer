/**
 * A tournament's player auction: the shapes shared by the rules, the
 * engine, the server store and the screens. A plain module (no server or
 * client imports), so every side reads the same definitions.
 *
 * One auction per tournament, under the tournament's id:
 *
 * - `auctions/{id}`: rules, teams and status (structural changes only).
 * - `auction_pool/{id}`: the players put up, as one list.
 * - `auction_lots/{id}_{seq}`: the log, one document per player brought up
 *   (its bids and its outcome). Server only.
 * - `auction_results/{id}`: who went where and for how much (sales, unsold
 *   players, trades). Purses are always counted from it, never patched.
 * - `auction_live/{id}`: the one small document every screen follows,
 *   written with each bid.
 * - `auction_registrations/{registrationId}`: players who put themselves forward,
 *   until an organiser approves them. Server only.
 */

export const AUCTIONS = "auctions";
export const AUCTION_POOL = "auction_pool";
export const AUCTION_LOTS = "auction_lots";
export const AUCTION_RESULTS = "auction_results";
export const AUCTION_LIVE = "auction_live";
export const AUCTION_REGISTRATIONS = "auction_registrations";

/** Amounts are shown as points or as money; nothing is ever charged. */
export type AmountUnit = "points" | "money";
export type AuctionStatus = "setup" | "live" | "paused" | "finished";
/** How the next player is chosen when the auctioneer names nobody. */
export type AuctionOrder = "manual" | "random" | "category";
/** Won by bidding, given by the auctioneer, or placed before the auction. */
export type SaleKind = "bid" | "direct" | "pre";
/** What the big screen shows; `auto` follows the auction. */
export type AuctionScreen = "auto" | "lot" | "purses" | "squads";

export const AUCTION_SCREENS: readonly AuctionScreen[] = [
  "auto",
  "lot",
  "purses",
  "squads",
];

/** From `from` upwards a bid rises by at least `step`. */
export interface IncrementSlab {
  from: number;
  step: number;
}

/** A group of players with its own base price and, optionally, a limit. */
export interface AuctionCategory {
  id: string;
  name: string;
  base_price: number;
  /** Most players of this category one team may hold; null: no limit. */
  max_per_team: number | null;
}

export interface AuctionRules {
  unit: AmountUnit;
  /** The sign shown before money amounts. */
  currency: string;
  /** What each team may spend. */
  purse: number;
  /** Base price of a player in no category. */
  base_price: number;
  increments: IncrementSlab[];
  min_squad: number;
  max_squad: number;
  categories: AuctionCategory[];
  order: AuctionOrder;
  /** Unsold players may come up again, at `reoffer_percent` of their base. */
  reoffer_unsold: boolean;
  reoffer_percent: number;
  /** Team owners may bid from their own phones. */
  owner_bidding: boolean;
  /** Seconds each bid leaves the others to answer; null: no clock. */
  timer_seconds: number | null;
  /** When the clock runs out the player is sold (or unsold) by itself. */
  auto_close: boolean;
}

/** Someone who may bid for a team from their own phone. */
export interface AuctionOwner {
  id: string;
  name: string | null;
}

export interface AuctionTeam {
  id: string;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  primary_color: string | null;
  owners: AuctionOwner[];
}

export interface AuctionDoc {
  id: string;
  tournament_id: string;
  /** The tournament's name when the auction was set up. */
  name: string;
  status: AuctionStatus;
  rules: AuctionRules;
  teams: AuctionTeam[];
  /** Players may put themselves forward through the registration link. */
  registration_open: boolean;
  /** When the squads were last copied to the teams. */
  squads_synced_at: string | null;
  /**
   * Which run of the bidding this is: 1, then one more each time the
   * organiser starts over. Lots carry it in their id, so a new run never
   * meets an old run's log.
   */
  run: number;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  version: number;
}

/**
 * Career figures shown on a player's card (from the app's own matches), as
 * they stood when the player was put in the pool or the organiser last
 * updated them. The optional ones came later: a player put in the pool
 * before has only the first five until their figures are updated.
 */
export interface PoolStats {
  matches: number;
  runs: number;
  wickets: number;
  strike_rate: number | null;
  economy: number | null;
  /** Batting. */
  innings?: number;
  not_outs?: number;
  highest?: number | null;
  /** The highest score was not out. */
  highest_not_out?: boolean;
  average?: number | null;
  fours?: number;
  sixes?: number;
  fifties?: number;
  hundreds?: number;
  /** Bowling. Overs as cricket writes them: 12.3 is 12 overs and 3 balls. */
  bowling_innings?: number;
  overs?: number;
  /** "3/24". */
  best?: string | null;
  bowling_average?: number | null;
  five_fors?: number;
  /** Fielding. */
  catches?: number;
  stumpings?: number;
  run_outs?: number;
}

export interface PoolPlayer {
  /** The player's user id. */
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  role: string | null;
  batting_hand: string | null;
  bowling_style: string | null;
  category_id: string | null;
  /** A base price of this player's own; null: the category's or the rules'. */
  base_price: number | null;
  stats: PoolStats | null;
  /**
   * The auction made this player's profile (added by name or from a
   * registration): the organiser may merge it into a player who turns out
   * to be on OpenScorer already.
   */
  added_new?: boolean;
}

export interface PoolDoc {
  id: string;
  players: PoolPlayer[];
  version: number;
  updated_at: string | null;
}

export interface Sale {
  player_id: string;
  name: string;
  team_id: string;
  price: number;
  /** The lot it was won in; null for a direct or early placement. */
  lot: number | null;
  kind: SaleKind;
  category_id: string | null;
  at: string;
}

export interface UnsoldEntry {
  player_id: string;
  name: string;
  /** The lot the player last came up in. */
  lot: number;
  /** How many times the player came up and found no bid. */
  rounds: number;
  at: string;
}

export interface TradeSide {
  team_id: string;
  player_ids: string[];
}

/** Players changing teams after the bidding; prices follow the players. */
export interface Trade {
  id: string;
  a: TradeSide;
  b: TradeSide;
  /** What team A also pays team B (negative: B pays A). */
  a_pays_b: number;
  note: string | null;
  by: string | null;
  at: string;
}

export interface ResultsDoc {
  id: string;
  sales: Sale[];
  unsold: UnsoldEntry[];
  trades: Trade[];
  /** Per team, what trades added to (or took off) its spending. */
  adjustments: Record<string, number>;
  version: number;
  updated_at: string | null;
}

export interface BidEvent {
  /** The command that placed it. */
  id: string;
  team_id: string;
  amount: number;
  by: string;
  at: string;
}

export interface LotOutcome {
  type: "sold" | "unsold" | "withdrawn";
  team_id: string | null;
  price: number | null;
  by: string;
  at: string;
}

/** The log of one player brought up: every bid, undone ones included. */
export interface LotDoc {
  id: string;
  auction_id: string;
  /** The run of the bidding it belongs to ({@link AuctionDoc.run}). */
  run: number;
  seq: number;
  player_id: string;
  name: string;
  category_id: string | null;
  base: number;
  /** An unsold player brought back. */
  reoffer: boolean;
  /** The unsold entry the player had before coming back, for undo. */
  was_unsold: UnsoldEntry | null;
  opened_by: string;
  opened_at: string;
  bids: BidEvent[];
  /** Bids taken back with Undo, kept for the record. */
  removed: BidEvent[];
  outcome: LotOutcome | null;
}

/** The player on the block, as every screen needs it. */
export interface LiveLot {
  seq: number;
  player_id: string;
  name: string;
  category_id: string | null;
  base: number;
  reoffer: boolean;
  /** Bids standing (undone ones not counted). */
  bids: number;
  /** The standing bid; null before the first. */
  amount: number | null;
  /** The team holding it. */
  team_id: string | null;
  /** When the clock runs out (server time); null: no clock running. */
  deadline: string | null;
  opened_at: string;
  /** The latest bids, newest last. */
  recent: Array<{ team_id: string; amount: number }>;
}

/** The latest outcome: what the "sold" graphic shows. */
export interface LiveLast {
  seq: number | null;
  player_id: string;
  name: string;
  outcome: "sold" | "unsold";
  team_id: string | null;
  price: number | null;
  at: string;
}

/** A team's count from the results, kept beside the lot for bid checks. */
export interface LiveTeam {
  id: string;
  spent: number;
  count: number;
  /** Players held per category id. */
  cats: Record<string, number>;
}

export interface LiveDoc {
  id: string;
  status: AuctionStatus;
  lot: LiveLot | null;
  last: LiveLast | null;
  /** The lot whose outcome Undo takes back; null: nothing to take back. */
  undo: number | null;
  teams: LiveTeam[];
  /** Lots opened so far (the next one is `lots + 1`). */
  lots: number;
  /**
   * The group the auctioneer last drew from (`DrawGroup.id`): the next
   * player comes from it too, until it is empty or another is chosen.
   */
  draw_from: string | null;
  screen: AuctionScreen;
  /**
   * The state every command is entered against: it moves with each change
   * to the auction (never with the big screen's view).
   */
  rev: number;
  /**
   * The version of `auction_results` this document was written with. A
   * screen follows the two through separate listeners: until the results
   * it holds are at least this new, it keeps showing the pair it had.
   */
  results_version: number;
  version: number;
  recent_command_ids: string[];
  updated_at: string | null;
}

/** The auction's four public documents, as a screen holds them. */
export interface AuctionData {
  auction: AuctionDoc | null;
  pool: PoolDoc | null;
  results: ResultsDoc | null;
  live: LiveDoc | null;
}

export type AuctionAction =
  | { type: "start" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "finish" }
  | { type: "reopen" }
  /**
   * Bring up `player_id`, or one at random from the group `from`
   * (`DrawGroup.id`); with neither, whoever the order picks.
   */
  | { type: "next"; player_id?: string | null; from?: string | null }
  | { type: "bid"; team_id: string; amount: number }
  | { type: "sell" }
  | { type: "unsold" }
  /** The clock ran out: sold to the standing bid, or unsold. */
  | { type: "close" }
  | { type: "undo" }
  /** Give a player to a team at a price, without bidding. */
  | { type: "assign"; player_id: string; team_id: string; price: number }
  /** Take a sold or unsold player back into the pool. */
  | { type: "release"; player_id: string }
  | { type: "screen"; screen: AuctionScreen };

export type AuctionActionType = AuctionAction["type"];

/**
 * An action as a screen sends it: `id` makes a repeated send harmless and
 * `rev` is the state it was entered against ({@link LiveDoc.rev}).
 */
export type AuctionCommand = AuctionAction & { id: string; rev: number };

/** Who sends a command. Owners are found among the teams' `owners`. */
export interface Actor {
  uid: string;
  organiser: boolean;
}

/** A player who put themselves forward through the registration link. */
export interface AuctionRegistration {
  id: string;
  auction_id: string;
  name: string;
  /** The name in lower case: how a second send of it is found. */
  name_key?: string;
  role: string | null;
  batting_hand: string | null;
  bowling_style: string | null;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  /** The player the organiser matched or added on approval. */
  player_id: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
}

/** A refusal by the auction's rules: `code` is worded by `auctionMessage`. */
export class AuctionRefusal extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "AuctionRefusal";
    this.code = code;
  }
}

/**
 * Bad input or a refused setup change, with a message to show as is.
 * `code` names the few refusals a caller tells apart (`closed`); `field`,
 * the form field the mistake is in (`purse`, `increments.1.step`), so a
 * form says it under that field.
 */
export class AuctionError extends Error {
  readonly code: string | null;
  readonly field: string | null;
  constructor(
    message: string,
    code: string | null = null,
    field: string | null = null,
  ) {
    super(message);
    this.name = "AuctionError";
    this.code = code;
    this.field = field;
  }
}

/** What the registration form takes (the form and the server agree). */
export const MAX_REGISTRATION_NAME = 60;
export const MAX_REGISTRATION_NOTE = 200;
/**
 * How many the organisers are given at once: of those waiting, and of those
 * decided. With as many as this on a screen there may be more.
 */
export const MAX_LISTED_WAITING = 200;
export const MAX_LISTED_DECIDED = 50;
