import { cardDate } from "~/lib/dates";

/** "15 Jul to 30 Aug 2024", or the one date there is. */
export const span = (from?: string | null, to?: string | null): string | null =>
  from && to && from !== to ? `${cardDate(from)} to ${cardDate(to)}` : from ? cardDate(from) : null;
