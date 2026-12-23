import type { SetupTeam } from "~/app/matches/create/match-setup";
import { matchMyPlayers, myPlayerHint, type MyPlayer } from "~/lib/my-players";
import { foundPlayerHint, playerMatches, type FoundPlayer } from "~/lib/player-search";

/** Somebody who may join a side; `note` tells them from others of their name. */
export interface Person {
  id: string;
  name: string;
  username?: string | null;
  photo?: string | null;
  note: string;
}

/**
 * Who can still join a side. Nothing typed: the people your teams are made
 * of, below those ticked by name. Typed: all who fit, your own people first,
 * then who else was `found`. The other side's own are found by name only.
 */
export function whoCanJoin({ typed, regulars, teammates, found, ticked, team, other }: {
  typed: string;
  regulars: readonly MyPlayer[];
  teammates: readonly FoundPlayer[];
  found: readonly FoundPlayer[];
  ticked: readonly Person[];
  team: SetupTeam;
  other?: SetupTeam;
}): Person[] {
  const theirs = new Set(other?.player_ids);
  const known: Person[] = matchMyPlayers(regulars.filter((p) => !theirs.has(p.id)), typed)
    .map((p) => ({ id: p.id, name: p.name, username: p.username, note: myPlayerHint(p) }));
  const byName: Person[] = [...teammates.filter((p) => playerMatches(typed, p)), ...found]
    .map((p) => ({ id: p.id, name: p.name, username: p.username, photo: p.photo, note: foundPlayerHint(p) }));
  const all = typed ? [...known, ...byName] : [...ticked.filter((p) => !known.some((k) => k.id === p.id)), ...known];
  const seen = new Set(team.player_ids);
  return all.filter((p) => {
    const first = !seen.has(p.id);
    seen.add(p.id);
    return first;
  });
}

/** A team with those just added to it, each once: the teams are read again later. */
export function withAdded(team: SetupTeam, added: readonly { id: string; name: string }[] = []): SetupTeam {
  const fresh = added.filter((p) => !team.player_ids?.includes(p.id));
  if (fresh.length === 0) return team;
  return {
    ...team,
    player_count: (team.player_count ?? 0) + fresh.length,
    player_ids: [...(team.player_ids ?? []), ...fresh.map((p) => p.id)],
    players: [...(team.players ?? []), ...fresh],
  };
}
