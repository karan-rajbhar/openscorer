/**
 * How an auction's amounts read: as points ("1,200 pts") or as money
 * ("₹1,200"), the organiser's choice in the rules. One spelling for every
 * screen, the big screen and the report. Nothing is ever charged: money is
 * only a way of showing the figures.
 */

import type { AuctionRules } from "./types";

export type AmountStyle = Pick<AuctionRules, "unit" | "currency">;

const FULL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
/** "1.5L", "12K": for the big screen and tight rows. */
const COMPACT = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatAmount(
  value: number,
  style: AmountStyle,
  { compact = false }: { compact?: boolean } = {},
): string {
  const figure = (compact ? COMPACT : FULL).format(Math.abs(value));
  const sign = value < 0 ? "-" : "";
  return style.unit === "money"
    ? `${sign}${style.currency}${figure}`
    : `${sign}${figure} pts`;
}

/** "points" or "money", for sentences ("Each team has 10,000 points"). */
export function unitWord(style: AmountStyle): string {
  return style.unit === "money" ? "money" : "points";
}

/** The label of an amount field: "Purse (points)" or "Purse (₹)". */
export function unitSuffix(style: AmountStyle): string {
  return style.unit === "money" ? style.currency : "points";
}
