import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isWorthWaking,
  sendFirst,
  sendWaiting,
  type Phone,
} from "../../../mobile/src/sending/send-waiting";
import type { BallEvent } from "~/app/matches/types";
import {
  cacheConfirmedState,
  cacheMatchData,
  getCachedMatchData,
  getConfirmedState,
  rememberScorer,
} from "~/lib/offline-match-cache";
import {
  enqueueAction,
  getDeadLetterActions,
  getPendingActions,
  getSavedUnread,
  setSavedUnread,
} from "~/lib/offline-queue";
import { onQueueFree, ownQueue, sentElsewhere } from "~/lib/queue-owner";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";

/** The site, as far as sending goes: it knows an id it has applied. */
let log: Array<{ match: string; id: string }>;
let requests: ReplayBatch[];
let refusals: Map<string, { code: string; error: string }>;
/** Runs before the site looks at request number `n` (from 1). */
let onRequest: (n: number, batch: ReplayBatch) => unknown;
/** Runs after it has done its work, before the phone hears. */
let onReply: (n: number) => unknown;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

async function site(url: string, init: RequestInit): Promise<Response> {
  expect(url).toBe("/api/scoring/replay");
  const batch = JSON.parse(String(init.body)) as ReplayBatch;
  requests.push(batch);
  const n = requests.length;
  const early = await onRequest(n, batch);
  if (early instanceof Response) return early;
  const results = [];
  for (const { id } of batch.actions) {
    const no = refusals.get(id);
    if (no) {
      results.push({ id, status: "failed", ...no });
      break;
    }
    const known = log.some((e) => e.id === id);
    if (!known) log.push({ match: batch.matchId, id });
    results.push({ id, status: known ? "duplicate" : "applied" });
  }
  await onReply(n);
  return json({ v: 1, results, delta: null });
}

const lost = () => {
  throw new TypeError("Network request failed");
};

let person: string | null | undefined;
let hidden: boolean;
let phone: Phone;

const EVENT = { runsScored: 1 } as BallEvent;
/** A ball scored without signal, on the match's page, by `scorer`. */
function ball(match: string, id: string, scorer = "ann") {
  rememberScorer(match, scorer);
  enqueueAction(
    match,
    "recordBall",
    { matchId: match, bowlerId: "b", batsmanId: "s", nonStrikerId: "n", event: EVENT },
    id,
    { instant: true },
  );
}
const waiting = (match: string) => getPendingActions(match).map((a) => a.queueId);
const notSaved = (match: string) =>
  getDeadLetterActions(match).map((d) => d.action.queueId);

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(site));
  log = [];
  requests = [];
  refusals = new Map();
  onRequest = () => undefined;
  onReply = () => undefined;
  person = "ann";
  hidden = true;
  phone = {
    person: vi.fn(async () => person),
    online: () => true,
    hidden: () => hidden,
    timeUp: () => false,
    read: vi.fn(async (id: string) => ({ snapshot: `${id} as read`, base: null })),
    tellRefused: vi.fn(async () => undefined),
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("balls sent by the phone app with their match closed", () => {
  it("sends every match in its own order, the one waiting longest first", async () => {
    vi.useFakeTimers({ now: 2_000, toFake: ["Date"] });
    ball("M1", "a1");
    vi.setSystemTime(1_000);
    ball("M2", "b1");
    vi.setSystemTime(3_000);
    ball("M1", "a2");
    expect(await sendWaiting(phone)).toEqual({ noReply: false });
    expect(log.map((e) => e.id)).toEqual(["b1", "a1", "a2"]);
    expect([waiting("M1"), waiting("M2")]).toEqual([[], []]);
    expect(phone.tellRefused).not.toHaveBeenCalled();
  });

  it("does nothing, and asks nobody, when nothing waits", async () => {
    await sendWaiting(phone);
    expect(phone.person).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
  });

  it.each([
    ["signed out", null],
    ["not known to be signed in yet", undefined],
  ])("keeps everything, as it was, while %s", async (_, who) => {
    ball("M1", "a1");
    const before = getPendingActions("M1");
    person = who;
    await sendWaiting(phone);
    expect(requests).toEqual([]);
    expect(getPendingActions("M1")).toEqual(before);
  });

  it("keeps everything without a connection", async () => {
    ball("M1", "a1");
    await sendWaiting({ ...phone, online: () => false });
    expect(requests).toEqual([]);
    expect(waiting("M1")).toEqual(["a1"]);
  });

  it("never sends one person's balls as another", async () => {
    ball("M1", "a1", "bob");
    ball("M2", "b1");
    await sendWaiting(phone);
    expect(log.map((e) => e.id)).toEqual(["b1"]);
    expect(waiting("M1")).toEqual(["a1"]);
  });

  it("stops where it is when the person signs out meanwhile", async () => {
    for (let i = 1; i <= 12; i += 1) ball("M1", `a${i}`);
    ball("M2", "b1");
    onReply = () => (person = null);
    await sendWaiting(phone);
    expect(requests).toHaveLength(1);
    expect(waiting("M1")).toEqual(["a11", "a12"]);
    expect(getPendingActions("M1").some((a) => a.sentAt)).toBe(false);
    expect(waiting("M2")).toEqual(["b1"]);
  });

  it("stops where it is when the phone wants its time back", async () => {
    for (let i = 1; i <= 12; i += 1) ball("M1", `a${i}`);
    let up = false;
    onReply = () => (up = true);
    await sendWaiting({ ...phone, timeUp: () => up });
    expect(requests).toHaveLength(1);
    expect(waiting("M1")).toEqual(["a11", "a12"]);
  });

  it("asks once more when no reply comes, with the same ids: nothing counts twice", async () => {
    ball("M1", "a1");
    ball("M1", "a2");
    onReply = (n) => n === 1 && lost();
    expect(await sendWaiting(phone)).toEqual({ noReply: false });
    expect(requests.map((r) => r.actions.map((a) => [a.id, a.resent]))).toEqual([
      [["a1", undefined], ["a2", undefined]],
      [["a1", true], ["a2", true]],
    ]);
    expect(log.map((e) => e.id)).toEqual(["a1", "a2"]);
    expect(waiting("M1")).toEqual([]);
  });

  it.each([
    ["no reply", lost],
    ["a server in trouble", () => json({ error: { code: "server_error", message: "x" } }, 503)],
  ])("gives up the whole round after %s twice, and keeps it all in order", async (_, answer) => {
    vi.useFakeTimers({ now: 1_000, toFake: ["Date"] });
    ball("M1", "a1");
    ball("M1", "a2");
    vi.setSystemTime(2_000);
    ball("M2", "b1");
    onRequest = answer;
    expect(await sendWaiting(phone)).toEqual({ noReply: true });
    expect(requests.map((r) => r.matchId)).toEqual(["M1", "M1"]);
    expect([waiting("M1"), waiting("M2")]).toEqual([["a1", "a2"], ["b1"]]);
    expect([notSaved("M1"), notSaved("M2")]).toEqual([[], []]);
  });

  it("gives up the round when the site does not take the sign-in", async () => {
    ball("M1", "a1");
    ball("M2", "b1");
    onRequest = () => json({ error: { code: "not_authenticated", message: "x" } }, 401);
    expect(await sendWaiting(phone)).toEqual({ noReply: false });
    expect(requests).toHaveLength(1);
    expect([waiting("M1"), waiting("M2")]).toEqual([["a1"], ["b1"]]);
  });

  it("puts what the server refuses on the match's not-saved list, says so once, and goes on", async () => {
    vi.useFakeTimers({ now: 1_000, toFake: ["Date"] });
    for (const id of ["a1", "a2", "a3"]) ball("M1", id);
    vi.setSystemTime(2_000);
    ball("M2", "b1");
    refusals.set("a2", { code: "action_refused", error: "Scored on another phone" });
    await sendWaiting(phone);
    expect(log.map((e) => e.id)).toEqual(["a1", "b1"]);
    expect(notSaved("M1")).toEqual(["a2", "a3"]);
    expect(waiting("M1")).toEqual([]);
    expect(phone.tellRefused).toHaveBeenCalledTimes(1);
  });

  it("says nothing of it while the app is in front", async () => {
    ball("M1", "a1");
    hidden = false;
    refusals.set("a1", { code: "action_refused", error: "No" });
    await sendWaiting(phone);
    expect(notSaved("M1")).toEqual(["a1"]);
    expect(phone.tellRefused).not.toHaveBeenCalled();
  });

  it("runs once when two things set it off together", async () => {
    ball("M1", "a1");
    await Promise.all([sendWaiting(phone), sendWaiting(phone)]);
    expect(requests).toHaveLength(1);
  });
});

describe("beside an open scoring page", () => {
  it("leaves that match to its page and sends the others", async () => {
    ball("M1", "a1");
    ball("M2", "b1");
    hidden = false;
    const flush = vi.fn();
    const close = ownQueue("M1", flush);
    await sendWaiting(phone);
    close();
    expect(log.map((e) => e.id)).toEqual(["b1"]);
    expect(waiting("M1")).toEqual(["a1"]);
    // In front it hears of the connection itself.
    expect(flush).not.toHaveBeenCalled();
  });

  it("in the background, asks that page to send its own", async () => {
    ball("M1", "a1");
    const flush = vi.fn(async () => undefined);
    const close = ownQueue("M1", flush);
    await sendWaiting(phone);
    close();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(requests).toEqual([]);
    expect(phone.read).not.toHaveBeenCalled();
  });

  it("comes back to a match whose page closed while it was busy with another", async () => {
    ball("M1", "a1");
    ball("M2", "b1");
    hidden = false;
    const close = ownQueue("M1", vi.fn());
    const stop = onQueueFree(() => void sendWaiting(phone));
    onReply = (n) => n === 1 && close();
    await sendWaiting(phone);
    stop();
    expect(log.map((e) => e.id)).toEqual(["b1", "a1"]);
  });

  it("does not start on a match whose page opened while it asked who is signed in", async () => {
    ball("M1", "a1");
    hidden = false;
    const closes: Array<() => void> = [];
    phone.person = async () => {
      closes.push(ownQueue("M1", vi.fn()));
      return "ann";
    };
    await sendWaiting(phone);
    closes.forEach((close) => close());
    expect(requests).toEqual([]);
    expect(waiting("M1")).toEqual(["a1"]);
  });

  it("hands over to a page that opens during a send, after the reply to what is on its way", async () => {
    for (let i = 1; i <= 12; i += 1) ball("M1", `a${i}`);
    hidden = false;
    let close = () => undefined as void;
    let handedOver: Promise<unknown> | undefined;
    const seen: string[][] = [];
    onRequest = () => {
      close = ownQueue("M1", vi.fn());
      handedOver = sentElsewhere("M1")!.then(() => seen.push(waiting("M1")));
    };
    await sendWaiting(phone);
    await handedOver;
    // Ten had left; the page finds the rest, never sent, and sends them.
    expect(requests).toHaveLength(1);
    expect(seen).toEqual([["a11", "a12"]]);
    expect(getPendingActions("M1").some((a) => a.sentAt)).toBe(false);
    // And it reads the match itself: an older copy must not land on its own.
    expect(phone.read).not.toHaveBeenCalled();
    close();
  });

  it("hands over without the reply when that does not come: the page sends the same ids again", async () => {
    vi.useFakeTimers();
    ball("M1", "a1");
    let close = () => undefined as void;
    onRequest = () => {
      close = ownQueue("M1", vi.fn());
      return new Promise(() => undefined);
    };
    const round = sendWaiting(phone);
    await vi.advanceTimersByTimeAsync(10_000);
    await round;
    expect(requests).toHaveLength(1);
    expect(getPendingActions("M1")).toMatchObject([
      { queueId: "a1", refused: false, sentAt: expect.any(Number) },
    ]);
    close();
  });
});

describe("the copy a match reopens from without signal", () => {
  const MATCH = { match: { id: "M1" } } as unknown as Parameters<typeof cacheMatchData>[1];

  beforeEach(async () => {
    cacheConfirmedState("M1", { snapshot: "before the balls", base: null });
    cacheMatchData("M1", MATCH);
    await vi.waitFor(async () => {
      expect(await getConfirmedState("M1")).not.toBeNull();
      expect(await getCachedMatchData("M1")).not.toBeNull();
    });
    await new Promise((r) => setTimeout(r, 5));
  });

  it("is read again once the balls are there", async () => {
    ball("M1", "a1");
    await sendWaiting(phone);
    await vi.waitFor(async () =>
      expect(await getConfirmedState("M1")).toEqual({ snapshot: "M1 as read", base: null }),
    );
  });

  // The page had an undo saved and no answer to the read after it, and was
  // closed: that was for the older copy, and the new one holds it.
  it("does not count twice what its page had saved and not read back", async () => {
    ball("M1", "a0");
    setSavedUnread("M1", getPendingActions("M1"));
    ball("M1", "a1");
    await sendWaiting(phone);
    await vi.waitFor(async () =>
      expect(await getConfirmedState("M1")).toEqual({ snapshot: "M1 as read", base: null }),
    );
    expect(getSavedUnread("M1")).toEqual([]);
  });

  it("is never the one from before the balls, when it could not be read", async () => {
    ball("M1", "a1");
    await sendWaiting({ ...phone, read: async () => null });
    expect(waiting("M1")).toEqual([]);
    expect(await getConfirmedState("M1")).toBeNull();
    // What the screen last showed has them.
    expect(await getCachedMatchData("M1")).not.toBeNull();
  });

  it("is none at all when some were refused as well: what was shown is wrong too", async () => {
    ball("M1", "a1");
    ball("M1", "a2");
    refusals.set("a2", { code: "action_refused", error: "No" });
    await sendWaiting({ ...phone, read: async () => lost() });
    expect(await getConfirmedState("M1")).toBeNull();
    expect(await getCachedMatchData("M1")).toBeNull();
  });

  it("is read again after a refusal too: the score moved on elsewhere", async () => {
    ball("M1", "a1");
    refusals.set("a1", { code: "action_refused", error: "Scored on another phone" });
    await sendWaiting(phone);
    await vi.waitFor(async () =>
      expect(await getConfirmedState("M1")).toMatchObject({ snapshot: "M1 as read" }),
    );
  });

  it("is left to a page that was open while it was read: that one knows more", async () => {
    ball("M1", "a1");
    const read = async () => {
      const close = ownQueue("M1", vi.fn());
      cacheConfirmedState("M1", { snapshot: "from the page", base: null });
      close();
      return { snapshot: "older", base: null };
    };
    await sendWaiting({ ...phone, read });
    await new Promise((r) => setTimeout(r, 30));
    expect(await getConfirmedState("M1")).toMatchObject({ snapshot: "from the page" });
  });

  it("stays when nothing got there", async () => {
    ball("M1", "a1");
    onRequest = lost;
    await sendWaiting(phone);
    expect(phone.read).not.toHaveBeenCalled();
    expect(await getConfirmedState("M1")).toEqual({ snapshot: "before the balls", base: null });
  });

  it("is not read while a reply is missing: it may or may not hold those balls", async () => {
    for (let i = 1; i <= 12; i += 1) ball("M1", `a${i}`);
    onRequest = (n) => n > 1 && lost();
    await sendWaiting(phone);
    expect(waiting("M1")).toEqual(["a11", "a12"]);
    expect(phone.read).not.toHaveBeenCalled();
    expect(await getConfirmedState("M1")).toBeNull();
  });
});

describe("waking the app for it", () => {
  it("is worth it only while this person has balls waiting", async () => {
    expect(await isWorthWaking(phone)).toBe(false);
    ball("M1", "a1");
    expect(await isWorthWaking(phone)).toBe(true);
    person = "bob";
    expect(await isWorthWaking(phone)).toBe(false);
    person = null;
    expect(await isWorthWaking(phone)).toBe(false);
  });

  it("is, as long as it is not known who is signed in", async () => {
    ball("M1", "a1");
    person = undefined;
    expect(await isWorthWaking(phone)).toBe(true);
  });
});

// A player recorded by mistake is replaced: a ball sent after it would still name them.
describe("what is sent before a change that must come after it", () => {
  const first = () => sendFirst("M1", () => sendWaiting(phone));

  it("asks for nothing when nothing waits", async () => {
    expect(await first()).toBe("sent");
    expect(phone.person).not.toHaveBeenCalled();
  });

  it("sends what waits when the match is not open", async () => {
    ball("M1", "a1");
    ball("M1", "a2");
    expect(await first()).toBe("sent");
    expect(log.map((e) => e.id)).toEqual(["a1", "a2"]);
  });

  it("leaves it to the scoring page that lies below", async () => {
    hidden = false;
    ball("M1", "a1");
    const flush = vi.fn(async () => localStorage.clear());
    const close = ownQueue("M1", flush);
    expect(await first()).toBe("sent");
    close();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(requests).toEqual([]);
  });

  it("says when it still waits", async () => {
    ball("M1", "a1");
    onRequest = lost;
    expect(await first()).toBe("waiting");
    expect(waiting("M1")).toEqual(["a1"]);
  });

  it("says when the site did not take it", async () => {
    ball("M1", "a1");
    refusals.set("a1", { code: "22000", error: "striker_mismatch" });
    expect(await first()).toBe("refused");
    expect(notSaved("M1")).toEqual(["a1"]);
    // Seen to, or left there: that is an old story the next time.
    expect(await first()).toBe("sent");
  });

  // A better signal would not help it.
  it("says so of one that is kept to be sent again, too", async () => {
    rememberScorer("M1", "ann");
    enqueueAction("M1", "setBowler", { matchId: "M1", inningsId: "i1", bowlerId: "b" }, "a1");
    refusals.set("a1", { code: "action_failed", error: "Try again later" });
    expect(await first()).toBe("refused");
    expect(waiting("M1")).toEqual(["a1"]);
  });
});
