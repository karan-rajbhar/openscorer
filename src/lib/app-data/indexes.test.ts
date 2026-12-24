import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";

const ID = "7f0c1c9e-3d0b-4c56-9f58-0c6f5a1b2c3d";

const ds = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () =>
    serverClientFor({
      ds: ds.current as MemoryDataSource,
      db: null,
      getUser: async () => null,
    }),
}));
vi.mock("../../../mobile/src/bridge/call-action", () => ({
  callAction: () => async () => null,
}));
// A hook here only hands back what it would load.
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => options,
  useInfiniteQuery: (options: unknown) => options,
  useQueryClient: () => null,
  keepPreviousData: undefined,
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("~/app/teams/actions", () => ({}));

import * as club from "../../../mobile/src/data/club";
import * as leaders from "../../../mobile/src/data/leaders";
import { matchPages } from "../../../mobile/src/data/match-pages";
import * as matches from "../../../mobile/src/data/matches";
import * as pages from "../../../mobile/src/data/pages";
import * as cups from "../../../mobile/src/data/tournament";
import * as player from "../../../mobile/src/data/player";
import * as search from "../../../mobile/src/data/search";
import * as team from "../../../mobile/src/data/team";

type Load = { queryFn: (from: { pageParam: unknown }) => Promise<unknown> };
/** Where a list goes on after its first page. */
const AFTER = [{ value: "2026-01-01T00:00:00Z", id: ID }];
const PAGES: Record<string, () => unknown> = {
  teams: () => team.useTeams(""),
  "teams by name": () => team.useTeams("riv"),
  team: () => team.useTeam(ID),
  "a team's matches": () => matchPages("team", ID),
  "a team's older matches": () => ({ queryFn: () => matchPages("team", ID).queryFn({ pageParam: [...AFTER, ...AFTER] }) }),
  player: () => player.usePlayerPage(ID),
  clubs: () => club.useClubs("", true),
  "clubs by name": () => club.useClubs("riv", true),
  club: () => club.useClub(ID),
  "a club's matches": () => matchPages("club", ID),
  "a club's older matches": () => ({ queryFn: () => matchPages("club", ID).queryFn({ pageParam: AFTER }) }),
  "who leads in a club": () => leaders.useLeaders("club", ID),
  "who leads in a tournament": () => leaders.useLeaders("tournament", ID),
  "the teams of a tournament's players": () => leaders.useTeamsOfPlayers("tournament", ID),
  players: () => player.usePlayers(""),
  "players by name": () => player.usePlayers("sol"),
  "a match of a record": () => player.usePlayed(ID),
  "a team's record": () => team.useTeamRecord(ID, true),
  "names in Search": () => search.useNames("riv"),
  "matches in Search": () => matches.useMatchSearch("riv", 5),
  "the latest results of teams": () => matches.useTeamResults([ID], true),
  tournaments: () => cups.useTournaments(true),
  "tournaments by name": () => cups.useTournamentSearch("cup"),
  tournament: () => cups.useTournamentPage(ID),
};

/**
 * The tests' database refuses a question that has no index, as Firestore
 * does (`src/test/needs-index.ts`): the app's tournament page worked
 * everywhere but on a phone, where it said "Check your connection".
 */
describe("what the phone app's pages ask the database", () => {
  it.each(Object.keys(PAGES))("has an index for all of it: %s", async (page) => {
    const memory = new MemoryDataSource({
      teams: [{ id: ID, name: "Team", club_id: ID }],
      users: [{ id: ID, full_name: "Player" }],
      clubs: [{ id: ID, name: "Club", name_lower: "club", is_public: true }],
      tournaments: [{ id: ID, name: "Cup", start_date: null }],
      matches: [],
      team_players: [{ id: ID, user_id: ID, team_id: ID }],
      player_matches: [],
      tournament_standings: [],
      tournament_registrations: [],
      club_seasons: [],
      club_hall_of_fame: [],
    });
    ds.current = memory;
    await (PAGES[page]!() as Load).queryFn({ pageParam: null });
    expect(memory.queryCount).toBeGreaterThan(0);
  });
});
