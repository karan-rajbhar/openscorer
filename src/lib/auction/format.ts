/**
 * How an auction's amounts read: as points ("1,200 pts") or as money
 * ("₹1,200"), the organiser's choice in the rules. One spelling for every
 * screen, the big screen and the report. Nothing is ever charged: money is
 * only a way of showing the figures.
 */

import type { AuctionRules } from "./types";

export type AmountStyle = Pick<AuctionRules, "unit" | "currency">;

const FULL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const LAKH = 100_000;
const CRORE = 10_000_000;

/** Up to two decimals, none trailing: 20, 20.5, 9.75. */
const words = (n: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);

/** Between a figure and its unit, so "20 L" never breaks across lines. */
const NBSP = "\u00a0";

/**
 * A positive amount of money in Indian words: "20 L", "9.75 Cr", as the
 * IPL writes them. `exact`: only when two decimals say it whole, else null
 * (the digits are shown); otherwise rounded down, so a purse or a bid
 * never reads as more than it is.
 */
function inWords(value: number, exact: boolean): string | null {
  for (const [size, unit] of [
    [CRORE, "Cr"],
    [LAKH, "L"],
  ] as const) {
    if (value < size) continue;
    // Two decimals of a lakh or a crore are whole thousands or lakhs.
    if (exact && value % (size / 100) !== 0) return null;
    // Counted in whole hundredths: (value / size) * 100 is a float that
    // can fall a hair short (1.15 Cr as 114.999…), and the floor then
    // takes a hundredth off.
    const hundredths = Math.floor(value / (size / 100));
    return `${words(hundredths / 100)}${NBSP}${unit}`;
  }
  return null;
}

/**
 * An amount as the auction shows it. Money from a lakh up in lakhs and
 * crores ("₹20 L", "₹9.75 Cr"), which a room reads at a glance where
 * "₹9,75,00,000" is a row of zeros, and in digits where the words would
 * round. `compact` (the big screen's tight places, chips) always uses the
 * words, rounded down. Below a lakh, and for points, the digits ("₹25,000",
 * "12,500 pts"): lakhs of points would read as money.
 */
export function formatAmount(
  value: number,
  style: AmountStyle,
  { compact = false }: { compact?: boolean } = {},
): string {
  const n = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (style.unit !== "money") return `${sign}${FULL.format(n)} pts`;
  return `${sign}${style.currency}${inWords(n, !compact) ?? FULL.format(n)}`;
}

/** The same within a sentence: a line never ends in the middle of it. */
export const amountOf = (value: number, style: AmountStyle): string =>
  formatAmount(value, style).replace(/ /g, NBSP);

/**
 * How to say `amounts` where they stand under each other: in words when the
 * words say every one of them whole, else all in digits. "₹81.5 L" under
 * "₹1,14,50,000" is two spellings, and they do not compare.
 */
export function amountsAlike(
  amounts: readonly number[],
  style: AmountStyle,
): (value: number) => string {
  const isWhole = (n: number) => n < LAKH || inWords(n, true) !== null;
  const one = style.unit !== "money" || amounts.map(Math.abs).every(isWhole);
  return (value) =>
    one
      ? formatAmount(value, style)
      : `${value < 0 ? "-" : ""}${style.currency}${FULL.format(Math.abs(value))}`;
}

/** The label of an amount field: "Purse (points)" or "Purse (₹)". */
export function unitSuffix(style: AmountStyle): string {
  return style.unit === "money" ? style.currency : "points";
}

/** What a word after a figure multiplies it by: "20 L", "1.5 cr", "25k". */
const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  l: LAKH,
  lac: LAKH,
  lakh: LAKH,
  lakhs: LAKH,
  cr: CRORE,
  crore: CRORE,
  crores: CRORE,
};

/**
 * A whole amount typed into a field, in digits ("1,00,000") or in words
 * after a figure ("20 L", "1.5 cr", "25k"); null while it is not one.
 */
export function typedAmount(text: string): number | null {
  const clean = text.replace(/,/g, "").trim().toLowerCase();
  // As many digits as a field in the app takes: "too large" can be said then.
  const match = /^(\d{1,14})(?:\.(\d{1,8}))?\s*([a-z]*)$/.exec(
    clean.replace(/\s+(?=\d)/g, ""),
  );
  if (!match) return null;
  const [, whole, fraction = "", word] = match;
  const times = word ? MULTIPLIERS[word] : 1;
  if (!times) return null;
  // In whole numbers, so 1.15 crore is 1,15,00,000 and not a hair under.
  const scale = 10 ** fraction.length;
  const units = Number(whole) * scale + Number(fraction || 0);
  if ((units * times) % scale !== 0) return null;
  const amount = (units * times) / scale;
  return Number.isSafeInteger(amount) ? amount : null;
}

/**
 * What a typed amount is, said back under its field so a zero too many
 * shows at once: "₹10 Cr (₹10,00,00,000)", "About ₹1.23 Cr (…)" where the
 * words round. Money from a lakh up; points only when typed in words.
 */
export function amountHint(
  text: string,
  style: AmountStyle,
): string | undefined {
  const n = typedAmount(text);
  if (n === null) return undefined;
  if (style.unit !== "money") {
    return /[a-z]/i.test(text) ? formatAmount(n, style) : undefined;
  }
  if (n < LAKH) return undefined;
  const exact = inWords(n, true) !== null;
  const words = `${style.currency}${inWords(n, false)}`;
  return `${exact ? "" : "About "}${words} (${style.currency}${FULL.format(n)})`;
}

/** "1 player", "12 players". */
export function playersText(count: number): string {
  return `${count} ${count === 1 ? "player" : "players"}`;
}
