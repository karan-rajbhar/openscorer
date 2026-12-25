import { saleImageModel, type SaleImageModel } from "~/components/auction/sale-share-layout";
import { squadsImageModel } from "~/components/auction/squads-share-layout";
import { teamColourOf } from "~/components/overlay/auction/view-model";
import { formatAmount, playersText } from "~/lib/auction/format";
import type { LiveLast } from "~/lib/auction/types";
import type { LiveAuction } from "./use-live-auction";
import { amountOnKey } from "./words";

/** What the auction's pictures say: the same as the site's. No phone code: tested in `src/lib/app-auction`. */

export interface SoldTo extends SaleImageModel {
  photo: string | null;
  logo: string | null;
  /** What it was made of: it may be taken back. */
  last: LiveLast;
}

/** The last sale, until the next player is up. Null: they went unsold, or were put in a team without a bid. */
export function saleOf({ auction, pool, live }: Pick<LiveAuction, "auction" | "pool" | "live">): SoldTo | null {
  const last = live?.last;
  if (!last?.price || live?.lot) return null;
  const player = pool?.players.find((p) => p.id === last.player_id) ?? null;
  const said = saleImageModel(auction, last, player);
  const team = auction.teams.find((t) => t.id === last.team_id);
  return said && { ...said, photo: player?.avatar_url ?? null, logo: team?.logo_url ?? null, last };
}

/** Whether it still counts: Undo takes it back. The list of sales comes a moment after the word of the last one. */
export const stillSold = ({ last }: SoldTo, { live, results }: Pick<LiveAuction, "live" | "results">): boolean =>
  [live?.last, ...(results?.sales ?? [])].some((sale) => sale?.player_id === last.player_id && sale.team_id === last.team_id && sale.price === last.price);

/** Every team with its players, the dearest first. */
export function squadsOf({ auction: { name, rules }, sum }: Pick<LiveAuction, "auction" | "sum">) {
  const { teams } = squadsImageModel(name, rules, sum);
  return {
    name,
    facts: `Auction squads · ${teams.length} ${teams.length === 1 ? "team" : "teams"} · ${playersText(sum.sold)}`,
    teams: teams.map(({ players, spent, ...said }, i) => {
      const { team } = sum.teams[i]!;
      return {
        ...said, id: team.id, logo: team.logo_url, colour: teamColourOf(team), spent: formatAmount(spent, rules),
        players: players.map((p) => ({ name: p.name, price: p.price > 0 ? amountOnKey(p.price, rules) : "Placed" })),
      };
    }),
  };
}

/** A team's card, and what is between two. */
export const CARD = 250;
export const GAP = 12;
export const widthOf = (columns: number): number => 28 + columns * (CARD + GAP) - GAP;
/** How high: a player's line, a card without any, and what stands over and under them all. */
const LINE = 22;
const EMPTY = 120;
const ROUND = 110;

/** How many teams stand side by side: as few as leave it no more than twice as high as wide. A chat shows a longer one too small to read. */
export function columnsOf(players: readonly number[]): number {
  for (let columns = 2; ; columns++) {
    let height = ROUND;
    for (let i = 0; i < players.length; i += columns) height += EMPTY + LINE * Math.max(1, ...players.slice(i, i + columns));
    if (columns === 4 || height <= 2 * widthOf(columns)) return columns;
  }
}
