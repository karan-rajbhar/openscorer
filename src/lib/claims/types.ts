/**
 * "This is me": somebody with an account takes over the player a scorer once
 * added by name, with every match that player has. What the website and the
 * phone app are told; the rules are in `~/lib/firebase/rpc/claims`.
 */

export interface NamedTeam {
  id: string;
  name: string;
  /**
   * No team, but the tournament whose auction made the player: its organisers
   * answer until a team has bought them.
   */
  cup?: true;
}

/** A player without an account, with nothing in it that is not public. */
export interface NamedPlayer {
  id: string;
  name: string;
  photo: string | null;
  /** The teams whose squads have them, else those they played for: at most three. */
  teams: NamedTeam[];
  moreTeams: number;
  matches: number;
  runs: number;
  wickets: number;
  /** When they last played (ISO), if they have. */
  lastPlayed: string | null;
  /**
   * The names of the teams they run (captain, vice-captain, admin of its club):
   * whoever gets the player runs those too (`runsToo`). Only for who gives them
   * away, with a yes or with their link; left out when there is none.
   */
  leads?: string[];
}

/**
 * - `asked`: somebody who runs a team of theirs has to say yes first.
 * - `waits`: they said yes, but a team of theirs is playing. It moves by
 *   itself once that match is over.
 * - `moving`: they said yes; some matches are still to be moved (`moveClaim`).
 * - `done`: all of it is theirs.
 * - `refused`: somebody who runs a team of theirs says it is not them, or that
 *   somebody else is.
 */
export type ClaimState = "asked" | "waits" | "moving" | "done" | "refused";

export interface MyClaim {
  id: string;
  /**
   * As they were when it was asked for: once it is done that player is no
   * more. The figures as they were when it began to move.
   */
  player: NamedPlayer;
  state: ClaimState;
  /** Of their matches (`player.matches`), how many are the claimer's by now. */
  moved: number;
  askedAt: string;
  /** Who has not answered yet: the team, and the names of those who may. */
  waitingFor: { team: NamedTeam; people: string[] }[];
}

/** For those who run a team of the player. */
export interface ClaimToAnswer {
  id: string;
  /** Who says they are that player. */
  who: {
    id: string;
    name: string;
    username: string | null;
    photo: string | null;
    matches: number;
  };
  player: NamedPlayer;
  /** Of the player's teams, those the person asked answers for. */
  teams: NamedTeam[];
  askedAt: string;
  /**
   * They were told no before, and a link made since asks once more
   * (`saidNoLine`). `by`: the name of who said it; null: the person asked.
   */
  saidNo?: { by: string | null };
}

/**
 * A player's own link: whoever opens it and signs in is that player. When the
 * name does not fit, or the team said no to them before, it asks first.
 */
export interface PlayerLink {
  url: string;
  /** The message to send, with the link in it. */
  text: string;
  /** For the one who sends it, not for the player: which teams go along (`runsToo`). Left out when there is none. */
  note?: string;
  /** Until when it works (ISO). */
  until: string;
}

/**
 * What such a link opens on.
 * - `open`: theirs for the taking, or for the asking (`PlayerLink`).
 * - `own`: the one who opened it made it: it is to be sent on.
 * - `yours`: the one who opened it said so already. `takePlayerLink` again
 *   answers how it stands.
 * - `used`: somebody else took it. `over`: out of date, taken back, or no such
 *   link.
 */
export interface OpenedLink {
  state: "open" | "own" | "yours" | "used" | "over";
  player: NamedPlayer | null;
  /** The name of who made it. */
  from: string | null;
}

export type Answer<T> =
  | { data: T; error: null }
  | { data: null; error: string };
