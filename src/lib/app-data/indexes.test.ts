import { readFileSync } from "node:fs";
import { join } from "node:path";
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
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("~/app/teams/actions", () => ({}));

import * as club from "../../../mobile/src/data/club";
import { matchPages } from "../../../mobile/src/data/match-pages";
import * as pages from "../../../mobile/src/data/pages";
import * as cups from "../../../mobile/src/data/tournament";
import * as player from "../../../mobile/src/data/player";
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
  clubs: () => club.useClubs(""),
  "clubs by name": () => club.useClubs("riv"),
  club: () => club.useClub(ID),
  "a club's matches": () => matchPages("club", ID),
  "a club's older matches": () => ({ queryFn: () => matchPages("club", ID).queryFn({ pageParam: AFTER }) }),
  tournaments: () => cups.useTournaments(),
  "tournaments by name": () => cups.useTournamentSearch("cup"),
  tournament: () => cups.useTournamentPage(ID),
};

/**
 * Firestore refuses a query that filters by one field and orders by another
 * unless that pair, in that direction, has an index. Neither the emulator
 * nor MemoryDataSource does: the app's tournament page worked everywhere
 * but on a phone, where it said "Check your connection".
 */
describe("what the phone app's pages ask the database", () => {
  const { indexes } = JSON.parse(
    readFileSync(join(process.cwd(), "firestore.indexes.json"), "utf8"),
  ) as {
    indexes: {
      collectionGroup: string;
      fields: { fieldPath: string; order?: string; arrayConfig?: string }[];
    }[];
  };
  // Fields that must equal something may stand in any order, before the one
  // the list is ordered by.
  const named = (table: string, fields: string[]) =>
    `${table}: ${[...fields.slice(0, -1).sort(), fields.at(-1)].join(", ")}`;
  const have = indexes.map((i) =>
    named(
      i.collectionGroup,
      i.fields.map((f) => `${f.fieldPath} ${f.order ?? f.arrayConfig}`),
    ),
  );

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
    const query = vi.spyOn(memory, "query");
    expect(await (PAGES[page]!() as Load).queryFn({ pageParam: null })).toBeTruthy();
    expect(query).toHaveBeenCalled();
    for (const [table, filters, options] of query.mock.calls) {
      const [order] = options?.orderBy ?? [];
      const same = filters.filter((f) => f.field !== order?.field);
      // One field alone needs no index of its own.
      if (!order || same.length === 0) continue;
      expect(have).toContain(
        named(table, [
          ...same.map(
            (f) =>
              `${f.field} ${f.op === "array-contains" ? "CONTAINS" : "ASCENDING"}`,
          ),
          `${order.field} ${order.direction === "desc" ? "DESCENDING" : "ASCENDING"}`,
        ]),
      );
    }
  });
});
