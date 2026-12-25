/** Leaving a team and deleting one: the words, the same on the site and in the app. */

import { listed } from "~/lib/claims/words";

/** Before somebody leaves the squad. `owns`: `mayDeleteTeam` (`~/lib/firebase/who-may`). */
export const leaveNote = ({
  manages,
  owns,
}: {
  manages: boolean;
  owns?: boolean;
}): string =>
  `Your matches and figures stay. ${
    owns
      ? "You still run the team."
      : manages
        ? "You will no longer run the team."
        : "Whoever runs the team can add you again."
  }`;

/** What needs a team (`~/lib/firebase/rpc/delete-team`). */
export interface TeamNeeds {
  matches: number;
  /** One of them has begun, or is over. */
  played: boolean;
  /** Tournaments that have it as one of their teams, in their auction, or both. */
  cups: { name: string; entered: boolean; auction: boolean }[];
}

/** Why a team cannot be deleted; null: nothing needs it. */
export function teamStays({ matches, played, cups }: TeamNeeds): string | null {
  const one = matches === 1;
  const so = `It is in ${matches} ${one ? "match" : "matches"}`;
  if (played) return `${so}. A team that has played stays.`;
  const where = cups.map(({ name, entered, auction }) =>
    !entered ? `the auction of ${name}` : auction ? `${name} and its auction` : name,
  );
  return (
    [
      matches && `${so} that ${one ? "has" : "have"} not been played. ${one ? "That has" : "Those have"} to be deleted first.`,
      cups.length && `It is in ${listed(where)}. The organisers have to take it out first.`,
    ]
      .filter(Boolean)
      .join(" ") || null
  );
}

/** The question whether to delete it. */
export const deleteTeamNote = (name: string): string =>
  `This removes ${name} with its squad and its photo, and players without an account who are in no other team and in no match. It cannot be undone.`;

/** Where to go once it is gone: its club, else all teams. */
export const afterTeamDeleteHref = (clubId?: string | null): string =>
  clubId ? `/clubs/${clubId}` : "/teams";
