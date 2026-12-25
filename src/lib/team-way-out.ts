/** Leaving a team: its words, the same on the site and in the app. */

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
