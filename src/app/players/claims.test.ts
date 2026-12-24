import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { state, after, send, squadChanged } = vi.hoisted(() => ({
  state: { client: null as unknown, ds: null as unknown },
  after: vi.fn<(work: () => Promise<void>) => void>(),
  send: vi.fn<(device: { user_id: string }, payload: string) => Promise<unknown>>(),
  squadChanged: vi.fn<(db: unknown, which: { teamId: string }) => Promise<void>>(),
}));
vi.mock("next/server", () => ({ after }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }),
}));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/live-sync", () => ({ notifySquadChanged: squadChanged }));
vi.mock("~/lib/push/web-push", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/push/web-push")>()),
  vapidKeysFromEnv: () => ({ publicKey: "pub", privateKey: "priv", subject: "mailto:x@y.z" }),
  sendWebPush: send,
}));

import { TRY_AGAIN } from "~/app/matches/errors";
import { claimsAfterMatch } from "~/lib/claims/follow-up";
import { setBlock } from "~/lib/blocks/store";
import type { Answer } from "~/lib/claims/types";
import type { AppUser } from "~/lib/firebase/auth-types";
import { ME, PLAYER, world } from "~/lib/firebase/rpc/__fixtures__/claims";
import { claimIdOf } from "~/lib/firebase/rpc/claim-docs";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import { clearMetadataCache } from "~/lib/metadata-cache";
import { PUSH_SUBSCRIPTIONS } from "~/lib/push/subscriptions";
import * as claims from "./claims";
import {
  answerClaim,
  claimPlayer,
  claimsToAnswer,
  findMyself,
  makePlayerLink,
  moveClaim,
  myClaims,
  playersWithoutAccount,
  readPlayerLink,
  takePlayerLink,
  whoTheyBecame,
  withdrawClaim,
} from "./claims";

let w: Awaited<ReturnType<typeof world>>;
const MINE = claimIdOf(PLAYER, ME);

function signIn(id: string | null) {
  state.client = serverClientFor({
    ds: w.raw,
    db: w.db,
    getUser: async () => (id ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser) : null),
    isBlocked: async (uid) => w.blocked.has(uid),
  });
}

/** What was left for after the response, done now: who was told what, and whose scorers got the squad. */
async function afterwards() {
  while (after.mock.calls.length) {
    for (const [work] of after.mock.calls.splice(0)) await work();
  }
  const pushed = send.mock.calls.splice(0).map(([device, payload]) => ({
    to: device.user_id,
    ...(JSON.parse(payload) as { title: string; body: string; url: string }),
  }));
  return { pushed, squads: squadChanged.mock.calls.splice(0).map(([, which]) => which.teamId) };
}
const NOTHING = { pushed: [], squads: [] };

const tokenOf = (url: string) => /^https:\/\/openscorer\.test\/join\/([\w-]{22,})$/.exec(url)![1]!;

/** A phone of theirs that wants to be told. */
const phoneOf = (uid: string) => ({
  id: `d-${uid}`,
  user_id: uid,
  endpoint: `https://fcm.googleapis.com/fcm/send/${uid}`,
  p256dh: "p",
  auth: "a",
});

async function linkFor(player = PLAYER) {
  signIn("cap1");
  return tokenOf((await makePlayerLink("t1", player)).data!.url);
}

beforeEach(async () => {
  clearMetadataCache();
  vi.clearAllMocks();
  send.mockResolvedValue({ ok: true, status: 201 });
  w = await world();
  state.ds = w.raw;
  await w.match("m1", [PLAYER, "a"]);
  await w.ds.insert(PUSH_SUBSCRIPTIONS, [ME, "cap1"].map(phoneOf));
  signIn(ME);
});

describe("\"This is me\", as the website and the app call it", () => {
  it("goes from the search to the player's matches", async () => {
    expect((await findMyself()).data).toMatchObject([
      { id: PLAYER, name: "edvin", matches: 1, runs: 10, teams: [{ id: "t1", name: "Lakeside Juniors" }] },
    ]);
    const asked = await claimPlayer(PLAYER);
    expect(asked).toMatchObject({ error: null, data: { state: "asked" } });
    expect((await myClaims()).data).toMatchObject([{ id: asked.data!.id, state: "asked", player: { id: PLAYER } }]);
    // Asked for already, so not offered again.
    expect(await findMyself()).toEqual({ data: [], error: null });

    signIn("cap1");
    const [waiting] = (await claimsToAnswer()).data!;
    expect(waiting).toMatchObject({
      who: { id: ME, name: "Edvin Norling", matches: 0 },
      player: { id: PLAYER },
      teams: [{ id: "t1" }],
    });
    expect((await claimsToAnswer("t1")).data).toEqual([waiting]);
    expect(await answerClaim(waiting!.id, true)).toEqual({ data: { state: "done" }, error: null });
    expect((await claimsToAnswer()).data).toEqual([]);

    signIn(ME);
    expect((await myClaims()).data).toMatchObject([{ state: "done", moved: 1 }]);
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("gives a link to send, which makes whoever opens it that player", async () => {
    signIn("cap1");
    const { data: link } = await makePlayerLink("t1", PLAYER);
    const token = tokenOf(link!.url);
    expect(link!.text).toContain("your 1 match and 10 runs for Lakeside Juniors");
    expect(link!.text.endsWith(link!.url)).toBe(true);

    signIn(null);
    expect((await readPlayerLink(token)).data).toMatchObject({
      state: "open",
      from: "Ravi Shinde",
      player: { id: PLAYER },
    });
    signIn(ME);
    expect(await takePlayerLink(token)).toMatchObject({ error: null, data: { state: "done", moved: 1 } });
    expect((await readPlayerLink(token)).data?.state).toBe("yours");
    expect(w.squadsOf(ME)).toEqual(["t1"]);
  });

  it("tells whoever sends a link that a team goes along, and not whom it is for", async () => {
    signIn("cap1");
    expect((await makePlayerLink("t1", PLAYER)).data).not.toHaveProperty("note");
    await w.ds.update("teams", "t1", { captain_id: PLAYER, created_by: "cap1" });
    const { data: link } = await makePlayerLink("t1", PLAYER);
    expect(link!.note).toBe("Whoever opens it will run Lakeside Juniors too.");
    expect(link!.text).not.toContain("run Lakeside");
  });

  it("tells anybody whom the player of an old link has become", async () => {
    const old = [PLAYER, `@${PLAYER}`];
    signIn(null);
    expect(await Promise.all(old.map((ref) => whoTheyBecame(ref)))).toEqual([null, null]);
    const token = await linkFor();
    signIn(ME);
    await takePlayerLink(token);
    signIn(null);
    expect(await Promise.all(old.map((ref) => whoTheyBecame(ref)))).toEqual([ME, ME]);
  });

  it("makes the profile of an account that has none yet", async () => {
    signIn("brandnew");
    await claimPlayer(PLAYER);
    expect(await w.ds.getById("users", "brandnew")).toMatchObject({ full_name: "Player" });
  });

  it("shows a team's players to anybody, and reads them once a minute", async () => {
    signIn(null);
    const first = await playersWithoutAccount("t1");
    expect(first.data).toMatchObject([{ id: PLAYER, name: "edvin", matches: 1 }]);
    const read = w.raw.billedReads;
    expect(await playersWithoutAccount("t1")).toEqual(first);
    expect(w.raw.billedReads).toBe(read);
    expect(await playersWithoutAccount("nowhere")).toEqual({ data: null, error: "That team is no longer here." });
  });
});

describe("who is told", () => {
  it("is whoever may answer, then the player once it is theirs, and nobody twice", async () => {
    await w.match("m2", [PLAYER], { live: true });
    await claimPlayer(PLAYER);
    expect(await afterwards()).toEqual({
      squads: [],
      pushed: [
        {
          to: "cap1",
          title: "Is Edvin Norling your edvin?",
          body: "Lakeside Juniors · 1 match, 10 runs. Tap to say yes or no.",
          url: "/teams/t1?tab=squad&yes=1",
          tag: `player-${MINE}`,
        },
      ],
    });
    await claimPlayer(PLAYER);
    expect(await afterwards()).toEqual(NOTHING);

    signIn("cap1");
    expect((await answerClaim(MINE, true)).data?.state).toBe("waits");
    await moveClaim(MINE);
    expect(await afterwards()).toEqual(NOTHING);

    // The scorer's last ball, with nobody else looking.
    await w.over("m2");
    signIn("scorer");
    claimsAfterMatch(state.client as ServerClient, "m2");
    expect(await afterwards()).toEqual({
      squads: ["t1"],
      pushed: [
        {
          to: ME,
          title: "Your matches are here",
          body: "2 matches and 20 runs are yours now.",
          url: `/players/${ME}`,
          tag: `player-${MINE}`,
        },
      ],
    });

    // Whoever said yes looks how it stands until they hear "done".
    signIn("cap1");
    expect((await moveClaim(MINE)).data?.state).toBe("done");
    expect((await answerClaim(MINE, true)).data?.state).toBe("done");
    signIn(ME);
    expect((await moveClaim(MINE)).data?.state).toBe("done");
    await claimPlayer(PLAYER);
    expect(await afterwards()).toEqual(NOTHING);
  });

  it("is each captain about their own team, and once who runs two of them", async () => {
    await w.inSquad("t2", PLAYER);
    await w.ds.update("teams", "t2", { vice_captain_id: "cap1" });
    await w.ds.insert(PUSH_SUBSCRIPTIONS, [phoneOf("cap2")]);
    await claimPlayer(PLAYER);
    expect((await afterwards()).pushed.map((p) => [p.to, p.body, p.url])).toEqual([
      ["cap1", "Lakeside Juniors · 1 match, 10 runs. Tap to say yes or no.", "/teams/t1?tab=squad&yes=1"],
      ["cap2", "Hilltop · 1 match, 10 runs. Tap to say yes or no.", "/teams/t2?tab=squad&yes=1"],
    ]);
  });

  it("is not somebody who blocked the one who asks, who learns nothing of it", async () => {
    await w.inSquad("t2", PLAYER);
    await w.ds.insert(PUSH_SUBSCRIPTIONS, [phoneOf("cap2")]);
    const asked = await claimPlayer(PLAYER);
    await afterwards();
    await withdrawClaim(MINE);
    await setBlock(w.raw, "cap1", ME, true);
    expect(await claimPlayer(PLAYER)).toEqual({ ...asked, data: { ...asked.data, askedAt: expect.anything() } });
    expect((await afterwards()).pushed.map((p) => p.to)).toEqual(["cap2"]);
    signIn("cap1");
    expect([await claimsToAnswer(), await claimsToAnswer("t1")]).toEqual([1, 2].map(() => ({ data: [], error: null })));
    signIn("cap2");
    expect((await claimsToAnswer()).data).toMatchObject([{ who: { id: ME } }]);
    // The question was never thrown away.
    await setBlock(w.raw, "cap1", ME, false);
    signIn("cap1");
    expect((await claimsToAnswer()).data).toMatchObject([{ who: { id: ME } }]);
  });

  it("is not the one who did it, nor anybody when their used link is opened again", async () => {
    const token = await linkFor();
    signIn(ME);
    await takePlayerLink(token);
    expect(await afterwards()).toEqual({ squads: ["t1"], pushed: [] });
    expect((await takePlayerLink(token)).data?.state).toBe("done");
    expect(await afterwards()).toEqual(NOTHING);
  });

  it("is an extra: a push that fails takes nothing back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    send.mockRejectedValue(new Error("push service down"));
    squadChanged.mockRejectedValue(new Error("live state down"));
    await claimPlayer(PLAYER);
    signIn("cap1");
    expect((await answerClaim(MINE, true)).data?.state).toBe("done");
    await afterwards();
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });
});

describe("what goes wrong", () => {
  const sentence = (answer: Answer<unknown>) => {
    expect(answer.data).toBeNull();
    // For people: no key of ours, and a full stop.
    expect(answer.error).toMatch(/^[A-Z][^_]*\.$|^You have reached |^This account has been blocked$/);
    return answer.error;
  };

  it("is said in words", async () => {
    signIn(null);
    expect(sentence(await claimPlayer(PLAYER))).toBe("Sign in first.");
    expect(sentence(await myClaims())).toBe("Sign in first.");
    signIn(ME);
    expect(sentence(await claimPlayer("cap2"))).toContain("They have an account of their own");
    expect(sentence(await claimPlayer("gone"))).toBe("That player is no longer here.");
    expect(sentence(await answerClaim(MINE, true))).toBe("This is no longer open.");
    expect(sentence(await makePlayerLink("t1", PLAYER))).toBe("Only someone who runs the team can do that.");
    expect(sentence(await takePlayerLink("x".repeat(24)))).toContain("no longer works");

    await claimPlayer(PLAYER);
    expect(sentence(await answerClaim(MINE, true))).toBe("Only someone who runs the team can do that.");
    signIn("cap1");
    await answerClaim(MINE, false);
    signIn(ME);
    expect(sentence(await claimPlayer(PLAYER))).toContain("ask their captain to send you your own link");

    await w.added("p2", "Edvin");
    await w.inSquad("t1", "p2");
    await w.match("m3", ["p2", ME]);
    expect(sentence(await claimPlayer("p2"))).toBe(
      "You and Edvin both played in one match, so that is someone else.",
    );
    w.blocked.add(ME);
    expect(sentence(await claimPlayer(PLAYER))).toBe("This account has been blocked");
  });

  it("is said in words to whoever says yes as well", async () => {
    await claimPlayer(PLAYER);
    await w.match("m3", [PLAYER, ME]);
    signIn("cap1");
    expect(sentence(await answerClaim(MINE, true))).toBe("They both played in one match, so they are two people.");

    await w.added("p2", "Edvin");
    await w.inSquad("t1", "p2");
    await w.person("k2", "Edvin Moberg");
    signIn("k2");
    await claimPlayer("p2");
    w.blocked.add("k2");
    signIn("cap1");
    expect(sentence(await answerClaim(claimIdOf("p2", "k2"), true))).toBe("That account has been blocked.");
  });

  it("is said in words while another yes for that player waits for a match", async () => {
    await w.match("m2", [PLAYER], { live: true });
    await w.person("k2", "Edvin Moberg");
    await claimPlayer(PLAYER);
    signIn("k2");
    await claimPlayer(PLAYER);
    signIn("cap1");
    expect((await answerClaim(MINE, true)).data).toEqual({ state: "waits" });
    for (const yes of [true, false]) {
      expect(sentence(await answerClaim(claimIdOf(PLAYER, "k2"), yes))).toBe(
        "Somebody else got a yes for this player already. If nothing comes of that, you are asked again.",
      );
    }
  });

  it("is said of a link too", async () => {
    const token = await linkFor();
    expect(sentence(await takePlayerLink(token))).toContain("for you to send on");
    signIn(ME);
    await takePlayerLink(token);
    await w.person("k2", "Edvin Moberg");
    signIn("k2");
    expect(sentence(await takePlayerLink(token))).toContain("Somebody else has used this link");
    await w.added("p2", "Edvin");
    await w.inSquad("t1", "p2");
    await w.inSquad("t2", "p2");
    signIn("cap1");
    expect(sentence(await makePlayerLink("t1", "p2"))).toContain("They are in other teams too");
  });

  it("is a limit on how often", async () => {
    for (let i = 1; i <= 6; i += 1) {
      await w.added(`p${i}`, `edvin ${i}`);
      await w.inSquad("t1", `p${i}`);
    }
    for (let i = 1; i <= 5; i += 1) expect((await claimPlayer(`p${i}`)).error).toBeNull();
    expect(sentence(await claimPlayer("p6"))).toContain("Too many wait for a yes already");
    for (let i = 1; i <= 5; i += 1) {
      await withdrawClaim(claimIdOf("p1", ME));
      await claimPlayer("p1");
    }
    await withdrawClaim(claimIdOf("p1", ME));
    expect(sentence(await claimPlayer("p1"))).toBe(
      `You have reached today's limit for "That's me". Try again tomorrow`,
    );
  });

  it("is nothing worse when the app sends what is no id", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const calls = Object.values(claims).filter((call) => call !== whoTheyBecame) as ((
      ...args: unknown[]
    ) => Promise<Answer<unknown>>)[];
    expect(calls).toHaveLength(11);
    for (const uid of [ME, "cap1", null]) {
      signIn(uid);
      for (const bad of [undefined, null, 7, {}, [], ["x"], { $ne: "" }, "", "a/b", "../users/x", "x".repeat(5000)]) {
        expect(await whoTheyBecame(bad as string)).toBeNull();
        for (const call of calls) {
          const answer = await call(bad, bad);
          expect(answer).toHaveProperty("data");
          if (answer.data === null && answer.error !== null) sentence(answer);
        }
      }
    }
    // Neither a yes nor a no.
    signIn(ME);
    await claimPlayer(PLAYER);
    signIn("cap1");
    for (const odd of ["true", 0, undefined, null]) sentence(await answerClaim(MINE, odd as unknown as boolean));
    expect((await claimsToAnswer()).data).toHaveLength(1);
  });
});

describe("what stays between those it concerns", () => {
  it("a link's secret is in no log, whatever happens", async () => {
    const token = await linkFor();
    const logged: unknown[] = [];
    for (const how of ["error", "warn", "log", "info"] as const) {
      vi.spyOn(console, how).mockImplementation((...args) => void logged.push(...args));
    }
    signIn(ME);
    vi.spyOn(w.raw, "getById").mockRejectedValue(new Error("14 UNAVAILABLE"));
    expect((await readPlayerLink(token)).error).toBe(TRY_AGAIN);
    expect((await takePlayerLink(token)).data).toBeNull();
    vi.restoreAllMocks();
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.map((l) => (l instanceof Error ? `${l.message} ${l.stack}` : JSON.stringify(l))).join()).not.toContain(token);
  });

  it("no email is told, to either side", async () => {
    await w.ds.insert("users_private", [
      { id: ME, email: "me@example.com" },
      { id: "cap1", email: "cap@example.com" },
      { id: PLAYER, email: "edvin@example.com" },
    ]);
    const heard: unknown[] = [await findMyself(), await playersWithoutAccount("t1"), await claimPlayer(PLAYER), await myClaims()];
    signIn("cap1");
    heard.push(await claimsToAnswer(), await makePlayerLink("t1", PLAYER), await answerClaim(MINE, true));
    heard.push(await afterwards());
    expect(JSON.stringify(heard)).not.toMatch(/example\.com|email/);
  });
});
