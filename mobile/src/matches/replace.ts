import type { PickerRow } from "~/app/matches/[id]/score/components/player-rows";
import { matchParts, partFigures, partInWords, type MatchPart } from "~/lib/match-players";
import type { Match, MatchTeam, TeamPlayer } from "~/lib/match-types";
import { byName, inSquadOrder } from "~/lib/player-order";
import { inningsInPlayOf } from "./match-words";

/** A player recorded by mistake: who it may be, who really played, and what becomes of both. No phone code: tested with the site. */

/** The row that leads there, for a scorer once somebody has a part in the match. */
export const REPLACE = { title: "Replace a player", note: "The wrong person was recorded" };
export const hasPlayed = (match: Match): boolean => matchParts(match).length > 0;
/** `player`: with that one open, as the wrong one. */
export const replacePath = (matchId: string, player?: string): string => `/matches/${matchId}/players${player ? `?player=${player}` : ""}`;

export interface Side {
  team: MatchTeam;
  /** Who has a part in the match, A to Z. */
  played: MatchPart[];
  /** The rest of the squad. */
  others: { id: string; name: string; note: string | null }[];
}

/** A squad may hold two of one name: this tells them apart, as on the site's page. */
const handleOf = ({ user }: TeamPlayer): string | null => (user?.username ? `@${user.username}` : null);

export function sidesOf(match: Match): Side[] {
  const parts = matchParts(match);
  return [match.team1, match.team2].map((team) => {
    const played = byName(parts.filter((p) => p.teamId === team.id), (p) => p.name);
    const others = inSquadOrder(team.team_players ?? []).filter((tp) => !played.some((p) => p.id === tp.user_id));
    return {
      team,
      played,
      others: others.map((tp) => {
        const elsewhere = parts.find((p) => p.id === tp.user_id);
        return { id: tp.user_id, name: tp.user?.full_name || "Player", note: elsewhere ? `Played for ${elsewhere.teamName}` : handleOf(tp) };
      }),
    };
  });
}

/** What they did, as a scorecard has it. */
export const figuresOf = (p: MatchPart): string => partFigures(p) || "Fielded";

/** Said of whoever has a part already: two people's figures would become one person's. */
export const HAS_PART = "Already in this match";

/** Who may really have played for a side instead of `fromId`: the rest of its squad first. */
export function whoRows(sides: readonly Side[], teamId: string, fromId: string): PickerRow[] {
  const has = new Set(sides.flatMap((s) => s.played.map((p) => p.id)));
  const squad = byName(sides.find((s) => s.team.id === teamId)?.team.team_players ?? [], (tp) => tp.user?.full_name).map((tp) => ({
    id: tp.user_id,
    name: tp.user?.full_name || "Player",
    username: tp.user?.username,
    detail: handleOf(tp),
    disabledReason: tp.user_id === fromId ? "Recorded by mistake" : has.has(tp.user_id) ? HAS_PART : null,
  }));
  return [...squad.filter((r) => !r.disabledReason), ...squad.filter((r) => r.disabledReason)];
}

export interface Change { is: "moves" | "stays"; title: string; note: string | null }

/** What replacing `part` with somebody does, line by line, before it is done. */
export function changeOf(match: Match, part: MatchPart, to: string): Change[] {
  const inn = match.status === "live" ? inningsInPlayOf(match) : undefined;
  const goesOn = inn?.is_completed ? null
    : inn?.batting_performances?.some((b) => b.user_id === part.id && b.is_current_batsman && !b.is_out) ? "bats"
      : inn?.bowling_performances?.some((b) => b.user_id === part.id && b.is_current_bowler) ? "bowls" : null;
  const justIn = part.batted && !part.balls && !part.runs && !part.out && !part.bowled && !part.catches && !part.stumpings && !part.runOuts;
  const award = match.player_of_the_match_id === part.id ? ", and player of the match" : "";
  return [
    justIn
      ? { is: "moves", title: `${to} takes the place of ${part.name}`, note: "Nothing scored yet" }
      : { is: "moves", title: `What ${part.name} did moves to ${to}`, note: `${partInWords(part)}${award}` },
    ...(goesOn ? [{ is: "moves" as const, title: `${to} ${goesOn} on from here`, note: null }] : []),
    { is: "stays", title: "The score stays the same", note: null },
    { is: "stays", title: `${part.name} stays in the squad`, note: null },
  ];
}

/** Balls and whatever else this phone has yet to send: they may still name the wrong one. */
export const waitingWords = (n: number): string | null =>
  n === 0 ? null : n === 1 ? "1 change still waits on this phone. It is sent first." : `${n} changes still wait on this phone. They are sent first.`;

/** Why nobody was replaced: what was scored here goes first. */
export const NOT_SENT = {
  waiting: "What you scored last could not be sent yet, so nobody was replaced. Try again when the signal is better.",
  refused: "Something you scored was not saved, so nobody was replaced. Look at it on the scoring page first.",
};

/** On a weak signal the answer gets lost: whether it is done all the same. */
export function isReplaced(match: Match, fromId: string, toId: string): boolean {
  const ids = matchParts(match).map((p) => p.id);
  return ids.includes(toId) && !ids.includes(fromId);
}

/** Asked of somebody who never signed in, once another has their part: they may be one person twice. */
export function leftoverWords(name: string, to: string, team: string, otherMatches: number): { title: string; note: string } {
  if (otherMatches === 0) return { title: `Take ${name} off the squad?`, note: `${name} has no other match and has never signed in. Left in the squad, they may be picked by mistake again.` };
  const one = otherMatches === 1;
  return {
    title: `Are ${name} and ${to} one person?`,
    note: `${name} has ${otherMatches} other ${one ? "match" : "matches"} and has never signed in. If they are one, put them together in the squad of ${team}, and ${one ? "it counts" : "they count"} for ${to} too.`,
  };
}
