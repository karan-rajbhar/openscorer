"use client";

import { createContext, useContext, useMemo, useState } from "react";
import {
  ExistingPlayerRow,
  PeopleGroup,
} from "~/components/players/player-choices";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import { matchMyPlayers, myPlayerHint, type MyPlayer } from "~/lib/my-players";
import {
  foundPlayerHint,
  SUGGESTIONS_SHOWN,
  whyNotAddable,
  type FoundPlayer,
} from "~/lib/player-search";
import { recentPlayers } from "~/lib/recent-players";

/**
 * The people the signed-in user's teams are made of (`useMyPlayers`), for
 * the "add a player" boxes under it. Nobody by default.
 */
export const MyPlayersContext = createContext<readonly MyPlayer[]>([]);

/**
 * Who of the scorer's own players this box can offer for `query`, with no
 * request: those this device added lately first, then the regulars. With
 * nothing typed, only people who can be added here and are in neither of
 * the match's squads (someone on the other side is rarely who is missing);
 * typed for, anyone who matches, so the scorer sees why one cannot be.
 */
export function useYourPlayers(
  query: string,
  teamName: string,
  exclude: ReadonlySet<string>,
): { player: FoundPlayer; hint: string; blocked: string | null }[] {
  const mine = useContext(MyPlayersContext);
  const describe = useContext(PlayerDescribeContext);
  // Read once the box shows (it only does after the page has loaded).
  const [recent] = useState(recentPlayers);
  return useMemo(() => {
    const regulars = new Map(mine.map((p) => [p.id, p]));
    const known: MyPlayer[] = [
      ...recent.map(
        (r) =>
          regulars.get(r.id) ?? {
            id: r.id,
            name: r.name,
            username: r.username ?? null,
            teams: 0,
            latest: [],
          },
      ),
      ...mine.filter((p) => !recent.some((r) => r.id === p.id)),
    ].filter((p) => !exclude.has(p.id));
    const typed = query.trim();
    return matchMyPlayers(known, typed)
      .map((p) => {
        const player = describe({
          id: p.id,
          name: p.name,
          username: p.username,
        });
        const blocked = whyNotAddable(player, teamName);
        const hint =
          blocked ??
          (player.teams?.length || p.teams === 0
            ? foundPlayerHint(player)
            : myPlayerHint(p));
        return {
          player,
          hint,
          blocked,
          elsewhere: Boolean(player.teams?.length),
        };
      })
      .filter((row) => typed || (!row.blocked && !row.elsewhere))
      .slice(0, SUGGESTIONS_SHOWN)
      .map(({ player, hint, blocked }) => ({ player, hint, blocked }));
  }, [mine, recent, describe, exclude, query, teamName]);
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
  rows: ReturnType<typeof useYourPlayers>;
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
