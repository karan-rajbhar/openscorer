import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }) }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import { answerClaim, claimPlayer, claimsToAnswer, makePlayerLink, moveClaim, myClaims, readPlayerLink, takePlayerLink, withdrawClaim } from "~/app/players/claims";
import type { Answer, MyClaim } from "~/lib/claims/types";
import type { AppUser } from "~/lib/firebase/auth-types";
import { ME, PLAYER, world } from "~/lib/firebase/rpc/__fixtures__/claims";
import { serverClientFor } from "~/lib/firebase/server-client";
import { carryOn, sayIt } from "../../../mobile/src/claims/carry";
import { leftToAnswer } from "../../../mobile/src/claims/claims";
import { drop, keepAll, keepYes, keptOf } from "../../../mobile/src/claims/kept";

/** The app's part with the server's own rules under it, and a line that dies where it hurts. */

const CAPTAIN = "cap1";
const MINUTE = 60_000;
const dead = (): never => { throw new TypeError("Network request failed"); };
/** It arrives and is done, but the answer does not come back. */
const lost = (action: (id: string) => Promise<Answer<MyClaim>>) => async (id: string): Promise<Answer<MyClaim>> => {
  await action(id);
  return dead();
};

let w: Awaited<ReturnType<typeof world>>;
const signIn = (id: string) => {
  state.client = serverClientFor({
    ds: w.raw, db: w.db, isBlocked: async () => false,
    getUser: async () => ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
};
const stands = () => keptOf(ME).mine.map((c) => [c.state, c.moved]);

/** An hour later for each test: the claim has the same id in all of them, and a pause is remembered by it. */
let now = Date.now();

beforeEach(async () => {
  now += 60 * MINUTE;
  for (const c of keptOf(ME).mine) drop(ME, c.id);
  w = await world();
});

/** As the captain sends it and the player opens it. */
async function linkOpened(): Promise<string> {
  signIn(CAPTAIN);
  const token = (await makePlayerLink("t1", PLAYER)).data!.url.split("/join/")[1]!;
  expect((await readPlayerLink(token)).data!.state).toBe("own");
  signIn(ME);
  expect((await readPlayerLink(token)).data!.state).toBe("open");
  return token;
}

describe("\"That's me\", with the server's own rules", () => {
  it("is done at once by the link, also when it is tapped again after a lost answer", async () => {
    await w.match("m1", [PLAYER, "a"]);
    const token = await linkOpened();
    await expect(sayIt(ME, () => lost(takePlayerLink)(token), moveClaim)).rejects.toThrow("Network");
    expect(stands()).toEqual([]);
    expect(await sayIt(ME, () => takePlayerLink(token), moveClaim)).toMatchObject({ error: null, data: { state: "done" } });
    expect(stands()).toEqual([["done", 1]]);
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("moves every match of a long career, though the line dies on the way", async () => {
    const all = Array.from({ length: 45 }, (_, i) => `m${100 + i}`);
    for (const id of all) await w.match(id, [PLAYER]);
    const token = await linkOpened();
    expect(await sayIt(ME, () => takePlayerLink(token), dead)).toMatchObject({ error: null, data: { state: "moving" } });
    const before = keptOf(ME).mine[0]!.moved;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(45);
    // It got through, but the phone did not hear of it.
    expect(await carryOn(ME, lost(moveClaim), now)).toBe(false);
    expect(stands()).toEqual([["moving", before]]);
    expect(await carryOn(ME, moveClaim, now)).toBe(true);
    expect(stands()).toEqual([["done", 45]]);
    expect(w.matchesOf(ME)).toEqual(all);
    expect(w.matchesOf(PLAYER)).toEqual([]);
  });

  describe("after a no", () => {
    const later = () => new Promise((resolve) => setTimeout(resolve, 2));
    async function toldNo() {
      signIn(ME);
      const { id } = (await claimPlayer(PLAYER)).data!;
      signIn(CAPTAIN);
      expect((await answerClaim(id, false)).data).toEqual({ state: "refused" });
      await later();
    }

    it("asks once more by the link the captain sends then", async () => {
      await w.match("m1", [PLAYER]);
      await toldNo();
      const token = await linkOpened();
      for (let i = 0; i < 2; i += 1) {
        expect(await sayIt(ME, () => takePlayerLink(token), moveClaim)).toMatchObject({ error: null, data: { state: "asked" } });
      }
      signIn(CAPTAIN);
      const [again] = (await claimsToAnswer()).data!;
      expect(again!.saidNo).toEqual({ by: null });
      expect((await answerClaim(again!.id, true)).data).toEqual({ state: "done" });
      expect(w.matchesOf(ME)).toEqual(["m1"]);
    });

    it("hears by an older link what can still be done", async () => {
      await w.match("m1", [PLAYER]);
      const token = await linkOpened();
      await later();
      await toldNo();
      signIn(ME);
      const { data, error } = await sayIt(ME, () => takePlayerLink(token), moveClaim);
      expect(data).toBeNull();
      expect(error).toContain("ask their captain to send you your own link");
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    });
  });
});

describe("the captain's yes, with the server's own rules", () => {
  it("waits for a match that is on, and their phone sees it through", async () => {
    await w.match("m1", [PLAYER]);
    await w.match("m2", [PLAYER], { live: true });
    signIn(ME);
    await sayIt(ME, () => claimPlayer(PLAYER), moveClaim);
    expect(stands()).toEqual([["asked", 0]]);

    signIn(CAPTAIN);
    const waiting = (await claimsToAnswer()).data!;
    expect(waiting).toHaveLength(1);
    const { id } = waiting[0]!;
    const { data } = await answerClaim(id, true);
    expect(data).toEqual({ state: "waits" });
    expect(leftToAnswer(waiting, waiting[0]!, "waits")).toEqual((await claimsToAnswer()).data);
    keepYes(CAPTAIN, id, "waits");
    expect(await carryOn(CAPTAIN, moveClaim, now)).toBe(false);
    await w.over("m2");
    expect(await carryOn(CAPTAIN, moveClaim, now + 5 * MINUTE)).toBe(true);
    expect(keptOf(CAPTAIN).others).toEqual([]);

    // Whose it is opens the app days later, and is told of the match that was on as well.
    signIn(ME);
    keepAll(ME, (await myClaims()).data!, [id]);
    expect(stands()).toEqual([["done", 2]]);
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
  });

  it("keeps a yes while the server stumbles, and lets go of one that was taken back", async () => {
    await w.match("m1", [PLAYER], { live: true });
    signIn(ME);
    const { id } = (await claimPlayer(PLAYER)).data!;
    signIn(CAPTAIN);
    keepYes(CAPTAIN, id, (await answerClaim(id, true)).data!.state);
    // Something nobody thought of: the server logs it and says to try again.
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.client = null;
    await carryOn(CAPTAIN, moveClaim, now);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    expect(keptOf(CAPTAIN).others).toEqual([{ id, state: "waits" }]);
    signIn(ME);
    expect((await withdrawClaim(id)).error).toBeNull();
    signIn(CAPTAIN);
    await carryOn(CAPTAIN, moveClaim, now + 5 * MINUTE);
    expect(keptOf(CAPTAIN).others).toEqual([]);
  });
});
