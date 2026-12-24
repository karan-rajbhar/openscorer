/**
 * One sale as a picture to send to the group, the way leagues post each
 * signing: SOLD in the buying team's colour, the player, the team and the
 * price, and the way to the board. What it says is worked out here (no
 * canvas, so it is tested on its own); `sale-share-image.ts` draws it.
 */
import { formatAmount } from "~/lib/auction/format";
import { categoryOf } from "~/lib/auction/summary";
import type { AuctionDoc, LiveLast, PoolPlayer } from "~/lib/auction/types";
import { playingRoleLabel } from "~/lib/player-profile";
import { readableTextOn } from "../overlay/overlay-themes";
import { teamColourOf } from "../overlay/auction/view-model";
import { teamCode } from "~/lib/auction/team-code";

export interface SaleImageModel {
  tournament: string;
  player: string;
  /** "All-rounder · Marquee", or null when there is nothing to say. */
  detail: string | null;
  team: string;
  code: string;
  /** The stamp's fill and the colour of its word. */
  colour: string;
  ink: string;
  price: string;
}

/** The sale's picture, or null when the last outcome was not a sale. */
export function saleImageModel(
  auction: Pick<AuctionDoc, "name" | "rules" | "teams">,
  last: LiveLast | null,
  player: Pick<PoolPlayer, "role" | "category_id"> | null,
): SaleImageModel | null {
  if (!last || last.outcome !== "sold" || last.price === null) return null;
  const team = auction.teams.find((t) => t.id === last.team_id);
  if (!team) return null;
  const colour = teamColourOf(team) ?? "#242267";
  const detail = [
    playingRoleLabel(player?.role),
    categoryOf(auction.rules, player?.category_id ?? null)?.name,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    tournament: auction.name,
    player: last.name,
    detail: detail || null,
    team: team.name,
    code: teamCode(team),
    colour,
    ink: readableTextOn(colour),
    price: formatAmount(last.price, auction.rules),
  };
}

/** What goes with the picture: the line itself, then the board's link. */
export function saleShareText(model: SaleImageModel, url: string): string {
  return `${model.player} sold to ${model.team} for ${model.price}\n${url}`;
}

/**
 * A name in at most two lines of `max` wide, broken between words (a word
 * too long for a line is cut with an ellipsis, as is a third line's worth).
 */
export function wrapName(
  text: string,
  max: number,
  measure: (text: string) => number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= max || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] = `${shown[1]} ${lines.slice(2).join(" ")}`;
  return shown.map((l) => fitWithEllipsis(l, max, measure));
}

function fitWithEllipsis(
  text: string,
  max: number,
  measure: (text: string) => number,
): string {
  if (measure(text) <= max) return text;
  let cut = text;
  while (cut.length > 1 && measure(`${cut}…`) > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
