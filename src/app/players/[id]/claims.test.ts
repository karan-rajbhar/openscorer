import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  useRouter: vi.fn(),
}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { FindMyself } from "~/components/claims/find-myself";
import { MyClaims } from "~/components/claims/my-claims";
import { IsThisYou, TheirLink } from "~/components/claims/no-account";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { clearMetadataCache } from "~/lib/metadata-cache";
import { findElements } from "~/test/find-elements";
import PlayerPage from "./page";

const seed = JSON.parse(
  readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8"),
) as Record<string, Doc[]>;

const squadRow = seed.team_players![0]!;
const team = seed.teams!.find((t) => t.id === squadRow.team_id)!;
const records = seed.player_matches!.filter((r) => r.user_id === squadRow.user_id);

/** Of its own: in the seed the owner made the team as well. */
const OWNER = "who-owns-the-club";

/** Added by name, in one squad, with matches. */
const PLAYER = String(squadRow.user_id);
const STRANGER = "somebody";

let ds: MemoryDataSource;

async function open(id: string, viewer: string | null, search: Record<string, string> = {}) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      viewer ? ({ id: viewer, email: null, phone: null, user_metadata: {} } as never) : null,
  });
  const before = ds.billedReads;
  const tree = await PlayerPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(search),
  });
  return { tree, reads: ds.billedReads - before };
}

beforeEach(() => {
  clearMetadataCache();
  ds = new MemoryDataSource({
    ...seed,
    users: [
      ...seed.users!.map((u) => (u.id === PLAYER ? { ...u, is_placeholder: true } : u)),
      { id: STRANGER, full_name: "Nils Holm", is_placeholder: false },
    ],
    clubs: seed.clubs!.map((c) => (c.id === team.club_id ? { ...c, owner_id: OWNER } : c)),
  });
});

describe("the page of a player without an account", () => {
  it("asks whoever looks whether it is them, with what the page has read", async () => {
    expect(records.length).toBeGreaterThan(0);
    const { tree } = await open(PLAYER, null);
    const [asked] = findElements(tree, IsThisYou);
    expect(asked!.props).toMatchObject({
      askNow: false,
      player: { id: PLAYER, matches: records.length, moreTeams: 0 },
    });
    expect(asked!.props.player.teams).toContainEqual({ id: team.id, name: team.name });
    expect(asked!.props.player.lastPlayed).toBe(records.map((r) => String(r.match_date)).sort().at(-1));
    expect(findElements(tree, TheirLink)).toHaveLength(0);
  });

  it("asks at once when they are back from signing in to say so", async () => {
    const { tree } = await open(PLAYER, STRANGER, { me: "1" });
    expect(findElements(tree, IsThisYou)[0]!.props.askNow).toBe(true);
  });

  it.each([
    ["the captain", String(team.captain_id)],
    ["who made the team", String(team.created_by)],
    ["who owns the club", OWNER],
  ])("gives their link to %s too, who may be that player all the same", async (_, viewer) => {
    const { tree } = await open(PLAYER, viewer, { me: "1" });
    // Nothing but what the browser needs: it is sent there.
    expect(findElements(tree, TheirLink)[0]!.props.team).toEqual({ id: team.id, name: team.name });
    // They may have tapped "That's me" before the server knew who they are.
    expect(findElements(tree, IsThisYou)[0]!.props.askNow).toBe(true);
  });

  it("costs no more than an account's page", async () => {
    const visit = async (is_placeholder: boolean) => {
      clearMetadataCache();
      await ds.update("users", PLAYER, { is_placeholder });
      const { tree, reads } = await open(PLAYER, null);
      expect(findElements(tree, IsThisYou)).toHaveLength(is_placeholder ? 1 : 0);
      return reads;
    };
    // The first visit of all makes what the later ones find.
    await visit(true);
    expect(await visit(true)).toBe(await visit(false));
  });
});

describe("one's own page", () => {
  it("offers to look for more matches at its end, and first where there are none", async () => {
    await ds.update("users", PLAYER, { is_placeholder: false });
    const full = (await open(PLAYER, PLAYER)).tree;
    expect(findElements(full, FindMyself).map((e) => e.props)).toEqual([
      { uid: PLAYER, noMatches: false, offered: true },
    ]);
    expect(findElements(full, MyClaims)).toHaveLength(1);

    const empty = (await open(STRANGER, STRANGER)).tree;
    expect(findElements(empty, FindMyself).map((e) => e.props)).toEqual([
      { uid: STRANGER, noMatches: true, offered: true },
    ]);
  });

  it("is nobody else's to look on", async () => {
    await ds.update("users", PLAYER, { is_placeholder: false });
    const { tree } = await open(PLAYER, STRANGER);
    expect(findElements(tree, FindMyself)).toHaveLength(0);
    expect(findElements(tree, MyClaims)).toHaveLength(0);
  });

  it("has the matches that moved to them at once, not after the minute it is kept", async () => {
    await ds.update("users", STRANGER, { updated_at: "2026-12-01T10:00:00.000Z" });
    await open(STRANGER, STRANGER);
    for (const r of records) await ds.update("player_matches", r.id, { user_id: STRANGER });
    // The last step of a move.
    await ds.update("users", STRANGER, { updated_at: "2026-12-20T10:00:00.000Z" });
    const { tree } = await open(STRANGER, STRANGER);
    expect(findElements(tree, FindMyself)[0]!.props.noMatches).toBe(false);
  });
});
