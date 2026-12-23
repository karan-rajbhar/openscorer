import type { MatchScorerUser } from "~/app/matches/mutations";

/** Who may score, apart from how it is shown. No phone code: tested with the site. */

/** What was typed to find somebody: an address is looked up whole, never letter by letter. */
export function typedIs(text: string): "nothing" | "a name" | "part of an email" | "an email" {
  const typed = text.trim();
  if (typed.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(typed) ? "an email" : "part of an email";
  return typed.length < 2 ? "nothing" : "a name";
}

export interface ScorerRow extends MatchScorerUser {
  note: string | null;
  /** Whoever started the match may take the others off it. */
  removable: boolean;
}

export function scorerRows(who: { createdBy: MatchScorerUser | null; matchAdmins: MatchScorerUser[] }, me: string | null | undefined): ScorerRow[] {
  const { createdBy, matchAdmins } = who;
  const mine = Boolean(me) && createdBy?.id === me;
  return [
    ...(createdBy ? [{ ...createdBy, note: mine ? "You started the match" : "Started the match", removable: false }] : []),
    ...matchAdmins
      .filter((p) => p.id !== createdBy?.id)
      .map((p) => ({ ...p, note: p.id === me ? "You" : p.username ? `@${p.username}` : null, removable: mine })),
  ];
}
