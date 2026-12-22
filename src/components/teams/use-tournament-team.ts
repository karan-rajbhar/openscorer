"use client";

import { useCallback, useRef } from "react";
import {
  createTournamentTeam,
  registerTeamForTournament,
} from "~/app/tournaments/actions";

interface MadeTeam {
  id: string;
  name: string;
  short_name: string | null;
}

/**
 * Makes a team in a tournament, for a form that waits for one answer. A team
 * that was made but could not be entered is entered when the form is sent
 * again, not made a second time.
 */
export function useTournamentTeam() {
  const waiting = useRef<{ tournamentId: string; team: MadeTeam } | null>(null);
  return useCallback(
    async (
      tournamentId: string,
      name: string,
      shortName: string,
    ): Promise<
      { team: MadeTeam; error: null } | { team: null; error: string }
    > => {
      const left = waiting.current;
      const again =
        left?.tournamentId === tournamentId &&
        left.team.name.toLowerCase() === name.trim().toLowerCase();
      const res = again
        ? {
            ...(await registerTeamForTournament(tournamentId, left.team.id)),
            team: left.team,
          }
        : await createTournamentTeam(tournamentId, name, shortName);
      if (res.team && !res.error) {
        waiting.current = null;
        return { team: res.team, error: null };
      }
      if (res.team) waiting.current = { tournamentId, team: res.team };
      return { team: null, error: res.error ?? "The team could not be created" };
    },
    [],
  );
}
