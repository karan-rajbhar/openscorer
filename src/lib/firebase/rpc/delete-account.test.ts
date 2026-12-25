/**
 * Deleting an account, for good. The proof first: somebody with a part in
 * every collection there is goes, and then every document of every collection
 * is read. Nothing says who they were, no figure has changed, and nothing of
 * anybody else's is lost.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FORMER_PLAYER } from "~/lib/former-player";
import { addReport, keepPictures } from "~/lib/reports/store";
import type { Firestore } from "firebase-admin/firestore";
import { serializableFirestore } from "~/test/serializable-firestore";
import { MemoryDataSource, type DataSource, type Doc } from "../datasource";
import { derivedFieldsDataSource } from "../derived-fields";
import { DERIVED_TABLES, TABLE_NAMES } from "../schema";
import { runScoringTransaction } from "../scoring/tx";
import { everything, GUEST, UID, WHO, wholeAccount } from "./__fixtures__/whole-account";
import { ACCOUNT_DELETIONS, deleteAccount, finishDeletion, finishDeletions, runAlone, type DeletionContext } from "./delete-account";
import { giveTo } from "./merge-player";

/**
 * Every collection there is. Somebody who goes is in it (`wholeAccount`), or
 * this says why it cannot name anybody. A new one is written here first, and
 * into `delete-account.ts`.
 */
const COLLECTIONS: Record<string, true | string> = {
  account_deletions: "written by the deletion itself: the day, once it is done",
  account_usage: true,
  auction_live: true,
  auction_lots: true,
  auction_pool: true,
  auction_registrations: true,
  auction_results: true,
  auctions: true,
  ball_logs: true,
  blocks: true,
  club_hall_of_fame: true,
  club_invitations: true,
  club_memberships: true,
  club_seasons: "a name and two days",
  clubs: true,
  corrections: true,
  follows: true,
  innings: true,
  invitations: true,
  leaderboards: true,
  live_scorecard: true,
  live_state: true,
  matches: true,
  moderators: true,
  overlay_state: true,
  overs: true,
  player_career_stats: true,
  player_claims: true,
  player_links: true,
  player_matches: true,
  player_merges: true,
  producer_tokens: true,
  push_log: "which news of a match was sent",
  push_subscriptions: true,
  reports: true,
  squad_leavers: true,
  stream_channels: true,
  team_players: true,
  teams: true,
  tournament_registrations: true,
  tournament_standings: "teams and their points",
  tournaments: true,
  turns: "an hour",
  usernames: true,
  users: true,
  users_private: true,
};

const AT = new Date("2026-12-24T10:00:00.000Z");
const MINUTE = 60_000;
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** What the deletion asks of Firebase, noted down. */
function firebase() {
  const photos = new Set([`${UID}/me.jpg`, `${UID}/before.jpg`, `${GUEST}/guest.jpg`, "a2/a2.jpg", "a11/a11.jpg"]);
  const accounts = new Set([UID, "a2", "co"]);
  return {
    photos,
    accounts,
    deletePhotos: async (id: string) => {
      for (const path of photos) if (path.startsWith(`${id}/`)) photos.delete(path);
    },
    deleteSignIn: async (uid: string) => void accounts.delete(uid),
  };
}

async function world() {
  const its = await wholeAccount();
  const fire = firebase();
  const ctx: DeletionContext = { ds: its.ds, db: its.db, deletePhotos: fire.deletePhotos, deleteSignIn: fire.deleteSignIn };
  return { ...its, fire, ctx, all: () => everything(its.raw) };
}

/** What they tap, what follows the answer, and the look back a while later. */
async function goes({ ctx }: { ctx: DeletionContext }) {
  await deleteAccount(ctx, UID);
  await finishDeletion(ctx, UID);
  later(2 * MINUTE);
  await finishDeletions(ctx);
}

const says = (doc: unknown, words = Object.values(WHO)) => {
  const text = JSON.stringify(doc).toLowerCase();
  return words.filter((w) => text.includes(w.toLowerCase()));
};
const traces = (docs: Map<string, Doc>) => [...docs].flatMap(([at, doc]) => says(doc).map((what) => `${at}: ${what}`));
const mentions = (doc: unknown) => says(doc).length > 0 || JSON.stringify(doc).includes(`"${UID}"`) || JSON.stringify(doc).includes(`:${UID}"`);
const tableOf = (at: string) => at.slice(0, at.indexOf("/"));
/** What changes though it names them nowhere: their address with a player who never signed in, and who owns their club now. */
const ALSO: Record<string, object> = {
  "users_private/named": { email: null, phone: null },
  "club_memberships/m2": { role: "owner" },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: AT });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("every collection there is", () => {
  /** The files that run (no tests, no fixtures), but for the browser's own store. */
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "__fixtures__" || entry.name === "test" ? [] : sources(at);
      return /\.(ts|tsx|mjs)$/.test(entry.name) && !entry.name.includes(".test.") && entry.name !== "device-store.ts" ? [readFileSync(at, "utf8")] : [];
    });

  it("is known here: the rules', the schema's and the ones the code names", () => {
    const code = sources(join(process.cwd(), "src"));
    const constants = new Map(code.flatMap((text) => [...text.matchAll(/\bconst ([A-Z][A-Z_]+)(?::[^=\n]+)? = "([a-z_]+)"/g)].map((m): [string, string] => [m[1]!, m[2]!])));
    const calls = /\b(?:ds|t|tx|db|raw|inner|reader|dds|firestore|getAdminFirestore\(\))\s*\.(?:getById|getByIds|query|count|sum|insert|update|delete|doc|docs|where|put|patch|collection|known|knownIn|pending|docAfter)(?:<[^(]*>)?\(\s*("[a-z_]+"|[A-Z][A-Z_]+)\b/g;
    const named = code.flatMap((text) => [...text.matchAll(calls)].map((m) => (m[1]!.startsWith('"') ? m[1]!.slice(1, -1) : constants.get(m[1]!)))).filter((name) => name !== undefined);
    const rules = [...readFileSync(join(process.cwd(), "firestore.rules"), "utf8").matchAll(/match \/([a-z_]+)\/\{id\}/g)].map((m) => m[1]!);
    const stored = TABLE_NAMES.filter((name) => !DERIVED_TABLES.includes(name));
    // It does look: these are named by a constant, and by nothing else.
    expect(named).toEqual(expect.arrayContaining(["usernames", "corrections", "ball_logs", "overlay_state", ACCOUNT_DELETIONS]));
    const there = new Set([...rules, ...stored, ...named].filter((name) => !(DERIVED_TABLES as readonly string[]).includes(name)));
    expect([...there].sort()).toEqual(Object.keys(COLLECTIONS).sort());
  });

  it("has them in it before they go, or cannot have", async () => {
    const { all } = await world();
    const withThem = new Set([...all()].filter(([, doc]) => mentions(doc)).map(([at]) => tableOf(at)));
    expect([...withThem].sort()).toEqual(Object.keys(COLLECTIONS).filter((name) => COLLECTIONS[name] === true).sort());
    // Every one of their words is somewhere, so a search for it means something.
    expect(new Set([...all().values()].flatMap((doc) => says(doc)))).toEqual(new Set(Object.values(WHO)));
  });
});

describe("an account deleted", () => {
  it("leaves nothing that says who they were, in any document there is", async () => {
    const its = await world();
    await goes(its);
    expect(traces(its.all())).toEqual([]);
    expect([...its.fire.photos]).toEqual(["a2/a2.jpg", "a11/a11.jpg"]);
    expect([...its.fire.accounts]).toEqual(["a2", "co"]);
    expect(its.all().get(`users/${UID}`)).toEqual({ id: UID, full_name: FORMER_PLAYER, is_former: true, is_placeholder: false, username: null, avatar_url: null });
    expect(its.all().get(`${ACCOUNT_DELETIONS}/${UID}`)).toEqual({ id: UID, day: "2026-12-24" });
  });

  it("changes no figure of any match", async () => {
    const its = await world();
    const before = its.all();
    await goes(its);
    const after = its.all();
    const figures = ["innings", "overs", "player_matches", "player_career_stats", "ball_logs", "tournament_standings"];
    const of = (docs: Map<string, Doc>) => [...docs].filter(([at]) => figures.includes(tableOf(at)));
    expect(of(after)).toEqual(of(before));
    expect(of(before).length).toBeGreaterThan(20);

    // The boards, the matches and the live documents: as they were but for the name.
    const plain = (doc: unknown) => JSON.parse(JSON.stringify(doc).split(WHO.name).join(FORMER_PLAYER)) as Doc;
    const board = [...before.keys()].find((at) => at.startsWith("leaderboards/") && UID in (before.get(at)!.players as object))!;
    const players = (doc: Doc) => doc.players as Record<string, Doc>;
    expect(players(after.get(board)!)).toEqual({ ...players(before.get(board)!), [UID]: { ...players(before.get(board)!)[UID], name: FORMER_PLAYER, avatar_url: null } });
    for (const id of ["M", "OLD"]) {
      const theirs = { match_admins: ["co"], match_streamers: id === "M" ? ["b4"] : undefined };
      expect(after.get(`matches/${id}`)).toEqual({ ...plain(before.get(`matches/${id}`)), ...(theirs.match_streamers ? theirs : { match_admins: ["co"] }) });
      const bumped = { version: expect.any(Number), updated_at: expect.any(String), match_rev: expect.any(String), overs_changed: [], innings_changed: [], events: [], client_action: null };
      const live = plain(before.get(`live_state/${id}`));
      expect(after.get(`live_state/${id}`)).toEqual({ ...live, ...bumped });
      const card = after.get(`live_scorecard/${id}`)!;
      expect(card).toEqual({ ...plain(before.get(`live_scorecard/${id}`)), version: expect.any(Number), updated_at: expect.any(String), live: expect.any(Object) });
      expect(card.version).toBeGreaterThan(before.get(`live_scorecard/${id}`)!.version as number);
      const { refs, ...copy } = after.get(`live_state/${id}`)!;
      expect(refs).toMatchObject({ names: { [UID]: FORMER_PLAYER, a2: "Player A2" } });
      expect(card.live).toEqual({ ...copy, id: undefined });
    }
  });

  it("takes only what was theirs, and leaves whatever does not name them as it was", async () => {
    const its = await world();
    const before = its.all();
    await goes(its);
    const after = its.all();
    expect([...before.keys()].filter((at) => !after.has(at)).sort()).toEqual([
      `account_usage/${UID}`,
      "auction_registrations/r1",
      `blocks/${UID}`,
      "club_invitations/ci1", "club_invitations/ci2",
      "club_memberships/m1", "club_memberships/m3",
      `follows/${UID}`,
      "invitations/i1", "invitations/i3",
      `moderators/${UID}`,
      expect.stringMatching(/^player_claims\//),
      "player_links/l1", "player_links/l2",
      "producer_tokens/tk1",
      "push_subscriptions/d1",
      `reports/player_${UID}`, `reports/player_${GUEST}`,
      "stream_channels/ch1",
      "team_players/tp_a1",
      `usernames/${WHO.handle}`,
      `users_private/${UID}`,
    ]);
    expect([...after.keys()].filter((at) => !before.has(at))).toEqual(["squad_leavers/TA_a1", `${ACCOUNT_DELETIONS}/${UID}`]);
    const others = [...before].filter(([at, doc]) => !mentions(doc) && !(at in ALSO));
    expect(others.length).toBeGreaterThan(60);
    for (const [at, doc] of others) expect([at, after.get(at)]).toEqual([at, doc]);
    for (const [at, now] of Object.entries(ALSO)) expect([at, after.get(at)]).toEqual([at, { ...before.get(at), ...now }]);
  });

  it("hands their club on to the admin who has been there longest: only an owner says who its admins are", async () => {
    const its = await world();
    await its.raw.update("club_memberships", "m2", { joined_at: "2026-05-01T00:00:00Z" });
    await its.raw.insert("club_memberships", [
      // Nobody signs in as this one, and that one runs nothing.
      { id: "m5", club_id: "C1", user_id: "named", role: "admin", status: "active", joined_at: "2026-01-01T00:00:00Z" },
      { id: "m6", club_id: "C1", user_id: "a4", role: "member", status: "active", joined_at: "2026-02-01T00:00:00Z" },
      { id: "m7", club_id: "C1", user_id: "a3", role: "admin", status: "active", joined_at: "2026-03-01T00:00:00Z" },
    ]);
    await goes(its);
    expect(its.all().get("clubs/C1")).toMatchObject({ owner_id: "a3" });
    expect(["m2", "m5", "m6", "m7"].map((id) => its.all().get(`club_memberships/${id}`)!.role)).toEqual(["admin", "admin", "member", "owner"]);
  });

  it("leaves a club nobody else runs as it is, without them", async () => {
    const its = await world();
    await its.raw.delete("club_memberships", "m2");
    await goes(its);
    expect(its.all().get("clubs/C1")).toMatchObject({ name: "Harbour CC", owner_id: UID });
  });

  it("leaves a player who only waited to become them as they are, with what was reported of them", async () => {
    const its = await world();
    await runScoringTransaction({ ds: its.ds, db: its.db }, (t) => giveTo(t, { from: "named", to: UID, how: "asked", by: ["a2"] }));
    await addReport(its.ds, { kind: "player", id: "named", name: "A rude name", maker: "named", by: "b1", why: "rude" });
    its.fire.photos.add("named/named.jpg");
    const before = its.all();
    expect(before.get("player_merges/named")).toMatchObject({ to: UID, matches: [], squads: null });
    await goes(its);
    expect(its.all().get("reports/player_named")).toEqual(before.get("reports/player_named"));
    expect(its.fire.photos.has("named/named.jpg")).toBe(true);
    expect(its.all().get("users/named")).toEqual(before.get("users/named"));
    expect(its.all().has("player_merges/named")).toBe(false);
  });

  it("leaves a picture that was taken off because of a report its 180 days, and says no more than whose account it was", async () => {
    const its = await world();
    const kept = await keepPictures(its.ds, `player_${UID}`, [{ field: "avatar_url", path: `kept/user-avatars/${UID}/me.jpg`, url: null }], true);
    await goes(its);
    expect(its.all().get(`reports/player_${UID}`)).toEqual({ id: `player_${UID}`, kind: "player", target_id: UID, kept, kept_until: "2027-06-22T10:00:00.000Z" });
    expect(its.all().has(`reports/player_${GUEST}`)).toBe(false);
    expect(traces(its.all())).toEqual([]);
  });

  it("leaves what they shared to the others", async () => {
    const its = await world();
    const before = its.all();
    await goes(its);
    const at = (where: string) => its.all().get(where)!;

    // Their teams go on under the one who leads them with them, and with everybody else in the squad.
    expect(at("teams/TA")).toMatchObject({ captain_id: null, vice_captain_id: "a2", created_by: "admin-user" });
    expect(at("teams/TB")).toMatchObject({ captain_id: "b1", vice_captain_id: null });
    const squad = (before.get("teams/TA")!.roster as { user_id: string }[]).filter((r) => r.user_id !== UID);
    expect(at("teams/TA").roster).toEqual(squad);
    expect(squad).toHaveLength(10);
    expect(at("clubs/C1")).toMatchObject({ name: "Harbour CC", owner_id: "a2", contact_email: null, contact_phone: null });
    expect(at("clubs/C2")).toEqual(before.get("clubs/C2"));

    // The match somebody else runs still waits for whom they invited, and so do the club and the auction.
    expect(at("invitations/i2")).toMatchObject({ status: "pending", scorer_match_ids: ["OTHER"], streamer_match_ids: [], auction_owner_keys: ["a|t1"], auction_ids: ["a"] });
    expect(at("invitations/i5")).toMatchObject({ status: "pending", scorer_tournament_ids: ["T1"] });
    expect(at("club_invitations/ci3")).toEqual(before.get("club_invitations/ci3"));
    // The other one goes on scoring the tournament, and they do not come back in its next match.
    expect(at("tournaments/T1")).toMatchObject({ name: "Cup", scorer_ids: ["co"] });

    expect(at("follows/b1").targets).toEqual(["team:TA", "player:a2"]);

    // What they reported is still looked into, and whoever blocked them does not see again what they made.
    expect(at("reports/team_TB")).toMatchObject({ times: 2, reporters: ["a2"], said: [{ by: null, text: null }, { by: "a2", text: "A rude name" }] });
    expect(at("blocks/b1")).toEqual(before.get("blocks/b1"));

    // Bought and sold as before, at the same price; the other owner still bids.
    expect(at("auctions/a")).toMatchObject({ owner_ids: ["b2"], version: (before.get("auctions/a")!.version as number) + 1 });
    const sales = (doc: Doc) => (doc.sales as { player_id: string; name: string }[]);
    expect(sales(at("auction_results/a"))).toEqual(sales(before.get("auction_results/a")!).map((s) => (s.player_id === UID ? { ...s, name: FORMER_PLAYER } : s)));
    expect(at("auction_results/a").trades).toEqual(before.get("auction_results/a")!.trades);
    const [player] = at("auction_pool/a").players as Doc[];
    expect(player).toMatchObject({ id: UID, name: FORMER_PLAYER, username: null, avatar_url: null, role: null, batting_hand: null, bowling_style: null });
    expect(at("auction_pool/a").player_ids).toEqual(before.get("auction_pool/a")!.player_ids);
    expect(at("auction_live/a")).toMatchObject({ rev: 7, last: { player_id: UID, name: FORMER_PLAYER } });

    // Who asked for the same player keeps their answer; who waits for one goes on waiting.
    const claims = [...its.all().values()].filter((d) => "asked_at" in d);
    expect(claims.map((c) => [c.user_id, c.state])).toEqual([["b3", "refused"], ["b5", "asked"]]);
    // An old link to whoever they had been leads to them, and so to nobody.
    expect(at(`player_merges/${GUEST}`)).toMatchObject({ to: UID, username: null, profile: { id: GUEST }, matches: ["OLD"] });
  });
});

describe("an address that is another account's too", () => {
  it("stays with that one: they sign in with it", async () => {
    const its = await world();
    const co = { id: "co", email: WHO.email, phone: WHO.phone, created_at: AT.toISOString(), updated_at: AT.toISOString() };
    await its.raw.insert("users_private", [co]);
    await goes(its);
    expect(its.all().get("users_private/co")).toEqual(co);
    // With a player added by name it was theirs, and with whoever is no more.
    expect(its.all().get("users_private/named")).toMatchObject({ email: null });
  });
});

describe("a match in play between two teams they are in neither of", () => {
  const NOT_THEIRS = { team1_id: "TX", team2_id: "TY", tournament_id: null, created_by: "b1", match_admins: ["b1"], match_streamers: [] };
  /** `M` once more, between others. */
  async function another(its: Awaited<ReturnType<typeof world>>, live: object, card: object) {
    const as = (at: string, more: object) => ({ ...its.all().get(`${at}/M`)!, ...more, id: "G" });
    const { snapshots: _, ...overlay } = as("overlay_state", { match_id: "G" }) as Doc & { snapshots: unknown };
    for (const [table, doc] of Object.entries({ matches: as("matches", NOT_THEIRS), live_state: as("live_state", { last_change: null, ...live }), live_scorecard: as("live_scorecard", card), overlay_state: overlay })) {
      await its.raw.insert(table, [doc]);
    }
  }
  const its = (all: Map<string, Doc>) => new Map([...all].filter(([at]) => at.endsWith("/G")));

  it("does not name them any more when they are a guest in it", async () => {
    const here = await world();
    await another(here, {}, {});
    expect(traces(its(here.all()))).toHaveLength(4);
    await goes(here);
    expect(traces(here.all())).toEqual([]);
  });

  it("is left alone when its umpire only has the same name", async () => {
    const here = await world();
    await another(here, { striker_id: "x1", striker_name: "Player X1", non_striker_id: "x2", non_striker_name: "Player X2", refs: { names: { x1: "Player X1" } } }, { players: ["x1"], names: ["Player X1"], live: null });
    const before = its(here.all());
    expect(traces(before)).toHaveLength(3);
    await goes(here);
    expect(its(here.all())).toEqual(before);
  });
});

describe("a name of one word", () => {
  it("goes where it stands alone, and stays in the name of somebody else", async () => {
    const its = await world();
    await its.raw.update("users", UID, { full_name: "Edvin" });
    const strap = { id: "s", type: "custom", title: "Edvin", subtitle: "Edvin Strand is next", detail: null, durationMs: 8000, at: 1 };
    await its.raw.update("overlay_state", "M", { strap, scene: { layout: "top", tickerText: "Edvin Strand made 40" } });
    await its.raw.update("club_hall_of_fame", "h1", { title: "Edvin makes 150" });
    await goes(its);
    expect(its.all().get("overlay_state/M")).toMatchObject({ strap: { ...strap, title: FORMER_PLAYER }, scene: { tickerText: "Edvin Strand made 40" } });
    // This one is about them, by their id.
    expect(its.all().get("club_hall_of_fame/h1")).toMatchObject({ title: `${FORMER_PLAYER} makes 150` });
  });
});

describe("an auction they have not come up in yet", () => {
  it("goes on without them: nobody can buy who will not play", async () => {
    const its = await world();
    const { id: _, ...auction } = its.all().get("auctions/a")!;
    const { id: __, ...pool } = its.all().get("auction_pool/a")!;
    await its.raw.insert("auctions", [{ ...auction, id: "soon", status: "setup" }]);
    await its.raw.insert("auction_pool", [{ ...pool, id: "soon" }]);
    await goes(its);
    const players = (pool.players as { id: string }[]).filter((p) => p.id !== UID);
    expect(players.length).toBeGreaterThan(0);
    expect(its.all().get("auction_pool/soon")).toMatchObject({ players, player_ids: players.map((p) => p.id), version: (pool.version as number) + 1 });
    expect(traces(its.all())).toEqual([]);
  });
});

describe("what somebody runs alone", () => {
  it("is named, so that they can hand it on before they go", async () => {
    const { raw, ds } = await wholeAccount();
    // All they run has somebody else in it who can go on.
    expect(await runAlone(ds, UID)).toEqual([]);

    // Who has no account cannot, nor who has gone.
    await raw.update("users", "a2", { is_placeholder: true });
    await raw.update("users", "admin-user", { is_former: true });
    const names = async () => (await runAlone(ds, UID)).map((r) => `/${r.kind}/${r.id} ${r.name}`);
    expect(await names()).toEqual(["/teams/TA Alpha", "/clubs/C1 Harbour CC", "/tournaments/T1 Cup"]);

    // A match that has not begun can wait for another scorer; what is over needs nobody.
    await raw.update("matches", "NEXT", { status: "live", title: "Alpha vs Beta" });
    await raw.update("tournaments", "T1", { status: "completed" });
    expect(await names()).toEqual(["/matches/NEXT Alpha vs Beta", "/teams/TA Alpha", "/clubs/C1 Harbour CC"]);
    await raw.update("matches", "NEXT", { match_admins: ["co"] });
    expect(await names()).toEqual(["/teams/TA Alpha", "/clubs/C1 Harbour CC"]);
  });
});

describe("a deletion that is held up", () => {
  /** The same world each time, on a server that writes only as long as `may` says so. */
  let seed: Record<string, Doc[]>;
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AT });
    seed = {};
    for (const [at, doc] of everything((await wholeAccount()).raw)) (seed[tableOf(at)] ??= []).push(doc);
    vi.useRealTimers();
  });

  function server(may: (write: number) => boolean) {
    const raw = new MemoryDataSource(seed);
    const fire = firebase();
    let writes = 0;
    let running = may;
    const write = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A) => {
      if (!running(writes++)) throw new Error("the server stopped");
      return fn(...args);
    };
    const inner = serializableFirestore(raw);
    const firestore = { ...inner, runTransaction: write(inner.runTransaction.bind(inner)) } as unknown as Firestore;
    const ds = new Proxy(raw, {
      get(target, key) {
        if (key === "firestore") return firestore;
        const it: unknown = Reflect.get(target, key);
        if (typeof it !== "function") return it;
        const fn = it.bind(target) as (...args: unknown[]) => Promise<unknown>;
        return ["insert", "update", "delete"].includes(String(key)) ? write(fn) : fn;
      },
    }) as DataSource;
    const ctx: DeletionContext = { ds: derivedFieldsDataSource(ds), db: firestore, deletePhotos: write(fire.deletePhotos), deleteSignIn: write(fire.deleteSignIn) };
    return { raw, fire, ctx, all: () => everything(raw), writes: () => writes, again: () => void (running = () => true) };
  }
  type Server = ReturnType<typeof server>;

  const answers = (work: Promise<void>) => work.then(() => true, () => false);
  const before = () => server(() => true).all();

  /** Done, and nobody else lost anything on the way. */
  function isDone({ all, fire }: Server) {
    const after = all();
    expect(traces(after)).toEqual([]);
    expect(after.get(`${ACCOUNT_DELETIONS}/${UID}`)).toEqual({ id: UID, day: "2026-12-24" });
    expect(after.get(`users/${UID}`)).toMatchObject({ full_name: FORMER_PLAYER, is_former: true });
    expect([...fire.accounts]).toEqual(["a2", "co"]);
    expect([...fire.photos]).toEqual(["a2/a2.jpg", "a11/a11.jpg"]);
    for (const [at, doc] of before()) {
      const untouched = !mentions(doc) || ["innings", "overs", "player_matches", "player_career_stats", "ball_logs"].includes(tableOf(at));
      if (untouched) expect([at, after.get(at)]).toEqual([at, { ...doc, ...ALSO[at] }]);
    }
    expect((after.get("teams/TA")!.roster as unknown[]).length).toBe(10);
    expect(after.get("invitations/i2")).toMatchObject({ status: "pending", scorer_match_ids: ["OTHER"], auction_ids: ["a"] });
    expect(after.get("auctions/a")).toMatchObject({ owner_ids: ["b2"] });
    expect(after.get("tournaments/T1")).toMatchObject({ scorer_ids: ["co"] });
  }

  it("is finished by whoever comes next, wherever the server stopped", async () => {
    const whole = server(() => true);
    await deleteAccount(whole.ctx, UID);
    await finishDeletion(whole.ctx, UID);
    expect(whole.writes()).toBeGreaterThan(50);
    for (let stops = 0; stops < whole.writes(); stops++) {
      const its = server((n) => n < stops);
      const said = await answers(deleteAccount(its.ctx, UID));
      await answers(finishDeletion(its.ctx, UID));
      // Before the first step nothing has begun. From then on they are nobody.
      if (stops === 0) expect([said, its.all()]).toEqual([false, before()]);
      else expect(its.all().get(`users/${UID}`)!.full_name).toBe(FORMER_PLAYER);
      if (said) expect(its.fire.accounts.has(UID)).toBe(false);
      its.again();
      later(11 * MINUTE);
      await finishDeletions(its.ctx);
      later(11 * MINUTE);
      await finishDeletions(its.ctx);
      if (stops > 0) isDone(its);
      vi.setSystemTime(AT);
    }
  }, 60_000);

  it("is finished after the answer when any one step fails", async () => {
    const whole = server(() => true);
    await deleteAccount(whole.ctx, UID);
    for (let fails = 0; fails < whole.writes(); fails++) {
      const its = server((n) => n !== fails);
      await answers(deleteAccount(its.ctx, UID));
      await finishDeletion(its.ctx, UID);
      if (fails === 0) continue; // Nothing had begun: they tap again.
      later(3 * MINUTE);
      await finishDeletions(its.ctx);
      isDone(its);
      vi.setSystemTime(AT);
    }
  }, 60_000);

  it("is one deletion, from two phones at once or tapped twice", async () => {
    const its = server(() => true);
    await Promise.all([deleteAccount(its.ctx, UID), deleteAccount(its.ctx, UID)]);
    await Promise.all([finishDeletion(its.ctx, UID), finishDeletion(its.ctx, UID)]);
    await deleteAccount(its.ctx, UID);
    await finishDeletion(its.ctx, UID);
    later(3 * MINUTE);
    await Promise.all([finishDeletions(its.ctx), finishDeletions(its.ctx)]);
    isDone(its);
    // And whoever asks once more finds nothing to do.
    const done = its.all();
    await deleteAccount(its.ctx, UID);
    await finishDeletion(its.ctx, UID);
    await finishDeletions(its.ctx);
    expect(its.all()).toEqual(done);
  });

  it("is looked at again: another server may have let them write once more", async () => {
    const its = server(() => true);
    await deleteAccount(its.ctx, UID);
    await finishDeletion(its.ctx, UID);
    // Nothing that names them is kept to finish it with.
    expect(its.all().get(`${ACCOUNT_DELETIONS}/${UID}`)).toEqual({ id: UID, day: "2026-12-24", next_at: "2026-12-24T10:02:00.000Z" });
    const live = its.all().get("live_state/OLD")!;
    await its.raw.update("live_state", "OLD", { last_change: { ...(live.last_change as object), uid: UID, name: WHO.name } });
    await its.raw.update("users", UID, { full_name: WHO.name, username: WHO.handle });
    await finishDeletions(its.ctx);
    expect(traces(its.all())).not.toEqual([]);
    later(3 * MINUTE);
    await finishDeletions(its.ctx);
    isDone(its);
  });

  it("can be begun by hand, for somebody who cannot sign in any more", async () => {
    const its = server(() => true);
    await its.raw.insert(ACCOUNT_DELETIONS, [{ id: UID, day: "2026-12-24", name: WHO.name, next_at: "2026-12-24T00:00:00.000Z" }]);
    await finishDeletions(its.ctx);
    later(3 * MINUTE);
    await finishDeletions(its.ctx);
    isDone(its);
  });

  it("costs one read when there is nothing to finish", async () => {
    const its = server(() => true);
    await finishDeletions(its.ctx);
    expect([its.raw.billedReads, its.writes()]).toEqual([1, 0]);
  });
});
