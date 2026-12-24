import { playersText } from "~/lib/auction/format";
import { setupSteps, type SetupStep } from "~/lib/auction/summary";
import type { AuctionDoc, PoolDoc } from "~/lib/auction/types";
import { inShort } from "~/lib/claims/words";

/** An auction before its start: what there is, what is missing, and the one thing that comes next. No phone code: tested in `src/lib/app-auction`. */

type Of = Pick<AuctionDoc, "rules" | "teams">;
type Pool = Pick<PoolDoc, "players"> | null;

/** What the one large key does. */
export type Next = "teams" | "players" | "start";
export const NEXT: Record<Next, string> = { teams: "Choose the teams", players: "Add the players", start: "Start the auction" };

/** Over the parts, until the first player is in. */
export const FIRST_TIME = "Every team gets the same purse and bids for players. You run it from this phone, and everybody follows on theirs. Nothing is charged: the amounts only decide who gets whom.";

/** The rules stand from the beginning, so they do not belong first. */
const ORDER: readonly SetupStep["key"][] = ["players", "teams", "owners", "rules"];

/** `next` is null until the players were read. A team without an owner holds nobody up: the auctioneer can bid for it. */
export function readyOf(auction: Of, pool: Pool): { rows: SetupStep[]; next: Next | null } {
  const { items } = setupSteps(auction, pool);
  const lacks = (key: SetupStep["key"]) => items.some((step) => step.key === key && !step.done);
  return {
    rows: ORDER.flatMap((key) => items.filter((step) => step.key === key)),
    next: lacks("teams") ? "teams" : !pool ? null : lacks("players") ? "players" : "start",
  };
}

/** Too few players for the squads the rules ask for: how many each team gets, and what could be asked for instead (`offer`; null where not every team gets one). */
export function fewOf({ rules, teams }: Of, pool: Pool): { said: string; rule: string; offer: number | null } | null {
  const players = pool?.players.length ?? 0;
  if (players === 0 || teams.length < 2 || players >= teams.length * rules.min_squad) return null;
  const each = Math.floor(players / teams.length);
  return {
    said: `${playersText(players)} for ${teams.length} teams is ${each || "not one"} each`,
    rule: `The rules ask for at least ${rules.min_squad} in a squad.`,
    offer: each || null,
  };
}

/** Whom nobody bids for from a phone of their own; null where owners do not bid, or every team has one. */
export function noOwnerSaid({ rules, teams }: Of): string | null {
  const names = teams.filter((team) => team.owners.length === 0).map((team) => team.name);
  if (!rules.owner_bidding || names.length === 0) return null;
  if (names.length === teams.length) return "No team has an owner signed in. You can bid for all of them yourself.";
  return `${inShort(names)} ${names.length === 1 ? "has" : "have"} no owner signed in. You can bid for ${names.length === 1 ? "it" : "them"} yourself.`;
}
