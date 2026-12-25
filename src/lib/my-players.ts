/**
 * The people a scorer's own teams are made of, kept on the device and
 * offered before anything is typed.
 *
 * Sides made afresh each weekend come from the same twenty-odd regulars,
 * and the one who is missing from today's squad is nearly always one of
 * them. Typing their name meant a search of everyone on OpenScorer over a
 * weak signal, while play waited. Kept here, a regular is one tap away,
 * found as the first letters are typed with no request at all, and can be
 * added without signal (the addition itself is queued: `addSquadPlayer`).
 *
 * The list is worked out on the server from the rosters on the scorer's
 * team documents (`myPlayersOf`), read at most twice a day, and kept in
 * localStorage (a few kilobytes: names and usernames, which are public
 * anyway). Sign-out clears it, as a shared phone changes hands.
 */

import {
  foundPlayerHint,
  playerMatches,
  SUGGESTIONS_SHOWN,
  whyNotAddable,
  type FoundPlayer,
} from "~/lib/player-search";

export interface MyPlayer {
  id: string;
  name: string;
  username: string | null;
  /** How many of the scorer's teams have them. */
  teams: number;
  /** The latest one or two of those teams, by name. */
  latest: string[];
}

/** Teams looked at (the latest made) and players kept. */
export const MY_PLAYER_TEAMS = 24;
export const MY_PLAYERS_KEPT = 60;

interface TeamRoster {
  name: string;
  created_at?: string | null;
  roster?: ReadonlyArray<{
    user_id?: string | null;
    user?: { full_name?: string | null; username?: string | null } | null;
  }> | null;
}

/**
 * The players of `teams`, each once: those in the most of them first (the
 * regulars), then those of the latest teams, then by name. Only the latest
 * {@link MY_PLAYER_TEAMS} teams count, so a side from years ago does not
 * crowd out this season's.
 */
export function myPlayersOf(
  teams: readonly TeamRoster[],
  { skip = [] }: { skip?: readonly string[] } = {},
): MyPlayer[] {
  const latestFirst = [...teams]
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, MY_PLAYER_TEAMS);
  const byId = new Map<string, MyPlayer & { first: number }>();
  latestFirst.forEach((team, at) => {
    for (const entry of team.roster ?? []) {
      const id = entry.user_id;
      const name = entry.user?.full_name?.trim();
      if (!id || !name || skip.includes(id)) continue;
      const player = byId.get(id) ?? {
        id,
        name,
        username: entry.user?.username ?? null,
        teams: 0,
        latest: [],
        first: at,
      };
      player.teams += 1;
      if (player.latest.length < 2 && !player.latest.includes(team.name)) {
        player.latest.push(team.name);
      }
      byId.set(id, player);
    }
  });
  return [...byId.values()]
    .sort(
      (a, b) =>
        b.teams - a.teams || a.first - b.first || a.name.localeCompare(b.name),
    )
    .slice(0, MY_PLAYERS_KEPT)
    .map(({ first: _first, ...player }) => player);
}

/** "In 12 of your teams", or "Plays for Lions, Tigers" for one or two. */
export function myPlayerHint(player: MyPlayer): string {
  return player.teams > 2
    ? `In ${player.teams} of your teams`
    : `Plays for ${player.latest.join(", ")}`;
}

/**
 * One of them as somebody found by name is: `foundPlayerHint` says of them
 * what `myPlayerHint` does. (Of more teams than two it says only how many.)
 */
export const asFound = ({ teams, latest, ...p }: MyPlayer): FoundPlayer => ({
  ...p,
  teams: teams > 2 ? Array<string>(teams).fill("") : latest,
});

/**
 * Those matching what is typed, in the list's order: the rule the boxes
 * use for the players already on the screen (`playerMatches`).
 */
export function matchMyPlayers(
  players: readonly MyPlayer[],
  query: string,
): MyPlayer[] {
  if (!query.trim()) return [...players];
  return players.filter((p) => playerMatches(query, p));
}

/** Somebody a box can add to a team, and why they cannot be (null: they can). */
export interface PlayerToAdd {
  player: FoundPlayer;
  hint: string;
  blocked: string | null;
}

/**
 * Who of the user's own players an "add a player" box offers for `query`,
 * with no request: those this device added lately first, then the regulars.
 * With nothing typed, only people who can be added here and are in neither
 * of the match's squads (someone on the other side is rarely who is
 * missing); typed for, anyone who matches, so the scorer sees why one
 * cannot be. `describe` says where a player stands in this match.
 */
export function ownPlayersToAdd({
  query,
  teamName,
  mine,
  recent,
  exclude,
  describe,
}: {
  query: string;
  teamName: string;
  mine: readonly MyPlayer[];
  recent: readonly Pick<FoundPlayer, "id" | "name" | "username">[];
  /** Listed already. */
  exclude: ReadonlySet<string>;
  describe: (player: FoundPlayer) => FoundPlayer;
}): PlayerToAdd[] {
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
      const player = describe({ id: p.id, name: p.name, username: p.username });
      const blocked = whyNotAddable(player, teamName);
      const hint =
        blocked ??
        (player.teams?.length || p.teams === 0
          ? foundPlayerHint(player)
          : myPlayerHint(p));
      return { player, hint, blocked };
    })
    .filter((row) => typed || (!row.blocked && !row.player.teams?.length))
    .slice(0, SUGGESTIONS_SHOWN);
}

const KEY = "cric-my-players";
/**
 * Read again from the server after this long. What this device adds joins
 * the list at once (`noteMyPlayers`); this is for what the other scorer's
 * phone added.
 */
export const MY_PLAYERS_FRESH_MS = 60 * 60 * 1000;

interface Kept {
  uid: string;
  at: number;
  players: MyPlayer[];
}

const isPlayer = (p: unknown): p is MyPlayer => {
  const v = p as Partial<MyPlayer> | null;
  return (
    typeof v?.id === "string" &&
    typeof v.name === "string" &&
    typeof v.teams === "number" &&
    Array.isArray(v.latest)
  );
};

/** What this device keeps for `uid`, and when it was read from the server. */
export function keptMyPlayers(
  uid: string,
): { players: MyPlayer[]; at: number } | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    if (
      kept?.uid === uid &&
      Array.isArray(kept.players) &&
      typeof kept.at === "number"
    ) {
      return { players: kept.players.filter(isPlayer), at: kept.at };
    }
  } catch {
    // Unreadable or no storage: read from the server.
  }
  return null;
}

export function keepMyPlayers(
  uid: string,
  players: readonly MyPlayer[],
  now: number = Date.now(),
): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        uid,
        at: now,
        players: players.slice(0, MY_PLAYERS_KEPT),
      } satisfies Kept),
    );
  } catch {
    // Not kept: read again next time.
  }
}

const noted = new Set<() => void>();

/**
 * Players just added to a squad on this device (`teamName`'s): whoever is
 * not in the kept list yet joins it at once, so someone made this morning
 * is offered for this afternoon's side without waiting for the list to be
 * read from the server again. Nothing on a device that keeps no list (its
 * first read will have them). The least regular give way when it is full.
 */
export function noteMyPlayers(
  players: readonly { id: string; name: string; username?: string | null }[],
  teamName: string,
): void {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    if (!kept || !Array.isArray(kept.players)) return;
    const known = new Set(kept.players.map((p) => p.id));
    const fresh: MyPlayer[] = [];
    for (const p of players) {
      if (!p.id || !p.name || known.has(p.id)) continue;
      known.add(p.id);
      fresh.push({
        id: p.id,
        name: p.name,
        username: p.username ?? null,
        teams: 1,
        latest: [teamName],
      });
    }
    if (fresh.length === 0) return;
    const room = Math.max(0, MY_PLAYERS_KEPT - fresh.length);
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ...kept,
        players: [...kept.players.slice(0, room), ...fresh].slice(
          0,
          MY_PLAYERS_KEPT,
        ),
      } satisfies Kept),
    );
  } catch {
    // Not kept: the next read from the server has them.
    return;
  }
  for (const listener of noted) listener();
}

/** Changes one player in the kept list, if they are in it; null takes them out. */
function changeKept(
  id: string,
  to: (player: MyPlayer) => MyPlayer | null,
): void {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    if (!kept?.players?.some((p) => p.id === id)) return;
    const players = kept.players.flatMap((p) => (p.id === id ? (to(p) ?? []) : p));
    localStorage.setItem(KEY, JSON.stringify({ ...kept, players } satisfies Kept));
  } catch {
    // No storage: they were not kept.
    return;
  }
  for (const listener of noted) listener();
}

/** Out of the kept list again (the server never got them): not offered any more. */
export const forgetMyPlayer = (id: string): void => changeKept(id, () => null);

/** Their name was corrected on this device. */
export const renameMyPlayer = (id: string, name: string): void =>
  changeKept(id, (p) => ({ ...p, name }));

/** Hears every change this device made to the list; returns how to stop. */
export function onMyPlayersNoted(listener: () => void): () => void {
  noted.add(listener);
  return () => {
    noted.delete(listener);
  };
}

export function clearMyPlayers(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
