"use client";

import { createContext, useContext, useMemo, useState } from "react";
import {
  ExistingPlayerRow,
  PeopleGroup,
} from "~/components/players/player-choices";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import {
  ownPlayersToAdd,
  type MyPlayer,
  type PlayerToAdd,
} from "~/lib/my-players";
import type { FoundPlayer } from "~/lib/player-search";
import { recentPlayers } from "~/lib/recent-players";

/**
 * The people the signed-in user's teams are made of (`useMyPlayers`), for
 * the "add a player" boxes under it. Nobody by default.
 */
export const MyPlayersContext = createContext<readonly MyPlayer[]>([]);

/** Who of the scorer's own players this box can offer for `query`: `ownPlayersToAdd`. */
export function useYourPlayers(
  query: string,
  teamName: string,
  exclude: ReadonlySet<string>,
): PlayerToAdd[] {
  const mine = useContext(MyPlayersContext);
  const describe = useContext(PlayerDescribeContext);
  // Read once the box shows (it only does after the page has loaded).
  const [recent] = useState(recentPlayers);
  return useMemo(
    () => ownPlayersToAdd({ query, teamName, mine, recent, exclude, describe }),
    [mine, recent, describe, exclude, query, teamName],
  );
}

/**
 * The scorer's own players as one-tap additions: before anything is typed,
 * and narrowed as a name is, without waiting for a search.
 */
export function YourPlayers({
  rows,
  label,
  teamName,
  disabled = false,
  adding = null,
  onPick,
}: {
  rows: PlayerToAdd[];
  label: string;
  teamName: string;
  disabled?: boolean;
  /** The player being added now (their row shows it). */
  adding?: string | null;
  onPick: (player: FoundPlayer) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <PeopleGroup label={label}>
      {rows.map(({ player, hint, blocked }) => (
        <ExistingPlayerRow
          key={player.id}
          player={player}
          hint={hint}
          blocked={blocked}
          teamName={teamName}
          adding={adding === player.id}
          disabled={disabled}
          onPick={onPick}
        />
      ))}
    </PeopleGroup>
  );
}
