/** How the auctioneer's page shares out its height. No phone code: tested in `src/lib/app-auction`. */

/** Between two keys, and above and below them. */
export const GAP = 7;
/** By how much text grows there, however large the phone has it: with more the keys would leave the screen. */
export const PAD_TEXT = 1.2;

/** `Amounts`, in every state. */
const AMOUNTS = 46;
/** Above the player, under them, and around the line for messages. */
const AIR = 20;
/** The price, where there is no room and where there is plenty. */
const PRICE = [40, 72] as const;
const lineOf = (price: number) => Math.round(price * 1.15);
/** A team's key: as high as this where there is room, and higher still where few teams leave more. */
const KEY = [72, 108] as const;
/** From here on it holds larger letters: a name on two lines and what is left. */
const LARGE_KEY = 84;

interface Page {
  /** From the bar at its top down to the phone's own. */
  height: number;
  /** By how much the phone's text is larger, up to 1.4. */
  text: number;
  teams: number;
}

export interface PadSizes {
  /** The player with their figures; else one line, for the sake of the keys. */
  full: boolean;
  player: number;
  price: number;
  /** The price's own line, and with who holds it and what a sale would leave them. */
  priceLine: number;
  stands: number;
  /** "Who bids 12,500 pts?" 0: only the row of amounts says it. */
  asks: number;
  /** A team's key: at least this high, and at most; with larger letters where it is that high. */
  low: number;
  high: number;
  large: boolean;
  /** All of them, as high as they go. What is not there of it they do without, or scroll. */
  teams: number;
  said: number;
  ends: number;
}

/**
 * From the page, the text and the number of teams alone, never from who is up
 * or what is bid: a team's key is in the same place all evening. What is over
 * goes to the keys first, then to the price, and with few teams to the keys
 * again. The player has their figures where every key fits as well; a tap
 * shows them in any case.
 */
export function padSizes({ height, text, teams }: Page): PadSizes {
  const grown = Math.min(text, PAD_TEXT);
  const rows = Math.ceil(teams / 2);
  // A name on two lines and what is left, or what a key at the bottom does and with what.
  const low = Math.ceil(46 * grown) + 6;
  const usual = Math.max(KEY[0], low);
  const all = (key: number) => rows * (key + GAP) - GAP;
  const said = 38 * grown;
  const under = 41 * grown;
  const rest = (player: number, asks: number) => height - (AIR + player + lineOf(PRICE[0]) + under + asks + GAP + AMOUNTS + GAP + all(low) + said + low);

  const figures = Math.max(48, 67 * text) + 8 + 38 * text;
  const question = 19 * grown + 6;
  const full = rest(figures, question) >= 0;
  const player = full ? figures : 41 * grown;
  const asks = full ? question : 0;
  const spare = Math.max(0, rest(player, asks));
  // Some air around the three lines, before anything else grows.
  const ends = low + Math.min(4, spare);
  const over = Math.max(0, spare - 4 - rows * (usual - low));
  const price = Math.round(Math.min(PRICE[1], PRICE[0] + over / 2));
  const left = Math.max(0, over - lineOf(price) + lineOf(PRICE[0]));
  // A third of it stays around the price.
  const high = Math.min(KEY[1], usual + Math.floor((left * 2) / 3 / rows));
  return { full, player, price, priceLine: lineOf(price), stands: lineOf(price) + under, asks, low, high, large: high >= LARGE_KEY, teams: all(high), said, ends };
}

/** What the keys have for themselves, once all else is there. */
export const roomForTeams = (height: number, { player, stands, asks, said, ends }: PadSizes): number =>
  height - (AIR + player + stands + asks + GAP + AMOUNTS + GAP + said + ends);
