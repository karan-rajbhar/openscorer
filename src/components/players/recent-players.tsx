"use client";

import { createContext, useContext, useState } from "react";
import {
  ExistingPlayerRow,
  PeopleGroup,
} from "~/components/players/player-choices";
import { whyNotAddable, type FoundPlayer } from "~/lib/player-search";
import { recentPlayers } from "~/lib/recent-players";

/**
 * Says where a player stands in this box's match (their squads, who they
 * played for). The scoring screen and Replace provide it.
 */
export const PlayerDescribeContext = createContext<
  (player: FoundPlayer) => FoundPlayer
>((player) => player);

const SHOWN = 3;

/**
 * Before anything is typed: the players this device added lately, so a
 * regular is one tap away. Mounted only once someone is about to add a
 * player, so reading storage here is safe.
 */
export function RecentPlayers({
  teamName,
  exclude,
  disabled = false,
  onPick,
}: {
  teamName: string;
  /** Already listed in this box. */
  exclude?: ReadonlySet<string>;
  disabled?: boolean;
  onPick: (player: FoundPlayer) => void;
}) {
  const [stored] = useState(recentPlayers);
  const describe = useContext(PlayerDescribeContext);
  const players = stored.filter((p) => !exclude?.has(p.id)).slice(0, SHOWN);
  if (players.length === 0) return null;
  return (
    <PeopleGroup label="Recently added">
      {players.map((recent) => {
        const player = describe(recent);
        return (
          <ExistingPlayerRow
            key={player.id}
            player={player}
            blocked={whyNotAddable(player, teamName)}
            teamName={teamName}
            disabled={disabled}
            onPick={onPick}
          />
        );
      })}
    </PeopleGroup>
  );
}
