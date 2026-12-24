import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRY_AGAIN } from "~/app/matches/errors";
import type { Answer, MyClaim } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { answering, carryOn, mayPass, sayIt, saying } from "../../../mobile/src/claims/carry";
import { keep, keepYes, keptOf } from "../../../mobile/src/claims/kept";
import { once } from "../../../mobile/src/data/under-way";
import { claim, player } from "./made-up";

const MINUTE = 60_000;
const said = (c: MyClaim): Answer<MyClaim> => ({ data: c, error: null });
const refused = (error: string): Answer<MyClaim> => ({ data: null, error });
const noLine = () => { throw new TypeError("Network request failed"); };

/** Somebody else for each test, with claims of their own: what is paused is remembered by a claim's id. */
let uid = "";
let id = "";
let n = 0;
beforeEach(() => {
  uid = `me${++n}`;
  id = `c${n}`;
});
const mine = (state: Parameters<typeof claim>[0], more: Partial<MyClaim> = {}) => claim(state, { id, ...more });
const stands = () => keptOf(uid).mine.map((c) => [c.state, c.moved]);

describe("\"That's me\"", () => {
  it("waits for a yes, and moves nothing", async () => {
    const move = vi.fn();
    expect(await sayIt(uid, async () => said(mine("asked")), move)).toEqual(said(mine("asked")));
    expect(move).not.toHaveBeenCalled();
    expect(stands()).toEqual([["asked", 0]]);
  });

  it("moves all there is, and shows how far it is", async () => {
    const steps = [mine("moving", { moved: 5 }), mine("moving", { moved: 10 }), mine("done")];
    const seen: unknown[] = [];
    const move = vi.fn(async () => {
      seen.push(...stands());
      return said(steps.shift()!);
    });
    expect((await sayIt(uid, async () => said(mine("moving")), move)).data!.state).toBe("done");
    expect(seen).toEqual([["moving", 0], ["moving", 5], ["moving", 10]]);
    expect(stands()).toEqual([["done", 12]]);
  });

  it("is said even if the line dies while the matches are moved", async () => {
    const answer = await sayIt(uid, async () => said(mine("moving")), vi.fn().mockResolvedValueOnce(said(mine("moving", { moved: 5 }))).mockImplementation(noLine));
    expect(answer.error).toBeNull();
    expect(stands()).toEqual([["moving", 5]]);
    // The app comes back to it.
    expect(await carryOn(uid, async () => said(mine("done")))).toBe(true);
    expect(stands()).toEqual([["done", 12]]);
  });

  it("stops when the server will not move the rest, and says why", async () => {
    const move = vi.fn(async () => refused(TRY_AGAIN));
    expect((await sayIt(uid, async () => said(mine("moving")), move)).data!.state).toBe("moving");
    expect(move).toHaveBeenCalledTimes(1);
    expect(keptOf(uid).mine[0]).toMatchObject({ state: "moving", trouble: TRY_AGAIN });
  });

  it("hands on why it is not them, and keeps nothing", async () => {
    expect(await sayIt(uid, async () => refused("You both played in one match."), vi.fn())).toEqual(refused("You both played in one match."));
    expect(stands()).toEqual([]);
  });

  it("does not ask for ever where the server gets nowhere", async () => {
    const move = vi.fn(async () => said(mine("moving")));
    await sayIt(uid, async () => said(mine("moving")), move);
    expect(move).toHaveBeenCalledTimes(200);
  });
});

describe("what was cut off", () => {
  it("costs nothing while nothing is under way", async () => {
    keep(uid, mine("asked"));
    keep(uid, mine("done", { id: `${id}b` }));
    const move = vi.fn();
    expect(await carryOn(uid, move)).toBe(false);
    expect(move).not.toHaveBeenCalled();
  });

  it("goes on for somebody one said yes to, as they may not open the app for days", async () => {
    keepYes(uid, id, "moving");
    const move = vi.fn().mockResolvedValueOnce(said(mine("moving", { moved: 5 }))).mockResolvedValueOnce(said(mine("done")));
    expect(await carryOn(uid, move)).toBe(true);
    expect(move.mock.calls).toEqual([[id], [id]]);
    expect(keptOf(uid)).toMatchObject({ mine: [], others: [] });
  });

  it("is looked at every five minutes while a match is on", async () => {
    keep(uid, mine("waits"));
    const move = vi.fn(async () => said(mine("waits")));
    const now = Date.now();
    for (const minutes of [0, 1, 4.9]) await carryOn(uid, move, now + minutes * MINUTE);
    expect(move).toHaveBeenCalledTimes(1);
    move.mockResolvedValue(said(mine("done")));
    expect(await carryOn(uid, move, now + 5 * MINUTE)).toBe(true);
    expect(stands()).toEqual([["done", 12]]);
  });

  it("is asked for again at once after a dead line, and after a pause when the server refused", async () => {
    keep(uid, mine("moving"));
    const move = vi.fn().mockImplementationOnce(noLine).mockResolvedValue(refused(TRY_AGAIN));
    const now = Date.now();
    expect(await carryOn(uid, move, now)).toBe(false);
    await carryOn(uid, move, now + 1);
    expect(move).toHaveBeenCalledTimes(2);
    expect(keptOf(uid).mine[0]!.trouble).toBe(TRY_AGAIN);
    await carryOn(uid, move, now + MINUTE);
    expect(move).toHaveBeenCalledTimes(2);
    await carryOn(uid, move, now + 6 * MINUTE);
    expect(move).toHaveBeenCalledTimes(3);
  });

  it("does not ask for the others once there is no line", async () => {
    keep(uid, mine("moving"));
    keepYes(uid, `${id}b`, "moving");
    const move = vi.fn(noLine);
    await carryOn(uid, move);
    expect(move).toHaveBeenCalledTimes(1);
  });

  it("is left alone while it is being sent", async () => {
    keep(uid, mine("moving", { player: player({ id: "busy" }) }));
    keepYes(uid, `${id}b`, "moving");
    const move = vi.fn(async () => said(mine("done")));
    let answered = () => {};
    const sending = [saying("busy"), answering(`${id}b`)].map((page) => once(page, "say", () => new Promise<void>((done) => { const before = answered; answered = () => { before(); done(); }; })));
    expect(await carryOn(uid, move)).toBe(false);
    expect(move).not.toHaveBeenCalled();
    answered();
    await Promise.all(sending);
    expect(await carryOn(uid, move)).toBe(true);
    expect(move).toHaveBeenCalledTimes(2);
  });

  it("is forgotten when it is no longer theirs to see through", async () => {
    keepYes(uid, id, "moving");
    keepYes(uid, `${id}b`, "moving");
    await carryOn(uid, vi.fn().mockResolvedValueOnce(refused("You no longer run this team.")).mockResolvedValueOnce(refused(TRY_AGAIN)));
    expect(keptOf(uid).others).toEqual([{ id: `${id}b`, state: "moving" }]);
  });
});

describe("what may pass, so that it is worth going on", () => {
  it("is a line that died and a database that did not answer, and never a no", () => {
    expect([NETWORK_ERROR_MESSAGE, TRY_AGAIN].map(mayPass)).toEqual([true, true]);
    expect(["This is no longer open.", "One match has both of them on its scorecard."].map(mayPass)).toEqual([false, false]);
  });
});
