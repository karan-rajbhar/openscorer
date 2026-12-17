import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOL_OFF_MS,
  deleteCopy,
  deviceStoreReady,
  getCopy,
  isQuotaError,
  MAX_KEPT_MATCHES,
  OP_TIMEOUT_MS,
  OPEN_TIMEOUT_MS,
  pruneCopies,
  putCopy,
  reportStorageFilling,
  reportStorageFull,
  requestPersistentStorage,
} from "./device-store";
import { reportClientError } from "./report-error";

vi.mock("./report-error", () => ({ reportClientError: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

/** The three copies the scoring screen keeps of a match, saved at `at`. */
async function copiesOf(id: string, at: number) {
  await putCopy("match", id, { id }, at);
  await putCopy("confirmed", id, { id }, at);
  await putCopy("undo", id, { v: 1 }, at);
}
const has = (id: string) =>
  Promise.all(
    (["match", "confirmed", "undo"] as const).map(
      async (k) => (await getCopy(k, id, Infinity)) !== null,
    ),
  );

describe("device store: the scoring screen's match copies", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps a copy as it was given, and not past a day", async () => {
    await putCopy("confirmed", "m", { snapshot: { a: [1, 2] }, fn: undefined });
    expect(await getCopy("confirmed", "m")).toEqual({ snapshot: { a: [1, 2] } });
    await putCopy("match", "old", { id: "old" }, Date.now() - DAY - 1000);
    expect(await getCopy("match", "old")).toBeNull();
  });

  it("removes other matches' copies older than a day, never the match on screen or queued ones", async () => {
    await copiesOf("today", NOW);
    await copiesOf("old", NOW - 3 * DAY);
    await copiesOf("old-queued", NOW - 3 * DAY);
    await copiesOf("on-screen", NOW - 5 * DAY);

    const removed = await pruneCopies(new Set(["on-screen", "old-queued"]), { now: NOW });

    expect(removed).toBe(3);
    expect(await has("old")).toEqual([false, false, false]);
    expect(await has("today")).toEqual([true, true, true]);
    expect(await has("on-screen")).toEqual([true, true, true]);
    expect(await has("old-queued")).toEqual([true, true, true]);
  });

  it(`keeps only the ${MAX_KEPT_MATCHES} other matches saved last`, async () => {
    for (let i = 0; i < MAX_KEPT_MATCHES + 2; i++) await copiesOf(`m${i}`, NOW - i * 60_000);
    await pruneCopies(new Set(), { now: NOW });
    const kept = [];
    for (let i = 0; i < MAX_KEPT_MATCHES + 2; i++) kept.push((await has(`m${i}`))[0]);
    expect(kept).toEqual([...Array(MAX_KEPT_MATCHES).fill(true), false, false]);
  });

  it("with `undoOnly`, removes undo histories alone; with `all`, every other match's copies", async () => {
    await copiesOf("a", NOW);
    await copiesOf("b", NOW);
    expect(await pruneCopies(new Set(), { all: true, undoOnly: true, now: NOW })).toBe(2);
    expect(await has("a")).toEqual([true, true, false]);
    expect(await pruneCopies(new Set(["b"]), { all: true, now: NOW })).toBe(2);
    expect(await has("a")).toEqual([false, false, false]);
    expect(await has("b")).toEqual([true, true, false]);
  });

});

describe("device store: a full storage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("makes room from other matches when full, and says so when it still cannot save", async () => {
    await copiesOf("other", Date.now());
    const quota = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(quota);

    expect(await putCopy("match", "m", { id: "m" })).toBe(true);
    expect(await has("other")).toEqual([false, false, false]);
    expect(await getCopy("match", "m")).toEqual({ id: "m" });
    expect(reportClientError).not.toHaveBeenCalled();

    put.mockImplementation(quota);
    expect(await putCopy("match", "m2", { id: "m2" })).toBe(false);
    await vi.waitFor(() => expect(reportClientError).toHaveBeenCalledTimes(1));
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toMatch(
      /^Storage full: match copies not saved on this device \(QuotaExceededError; localStorage \d+ chars/,
    );
  });

  it("reports a full storage once per page for each kind of data", async () => {
    reportStorageFull("scoring actions", new DOMException("full", "QuotaExceededError"));
    reportStorageFull("scoring actions", new DOMException("full", "QuotaExceededError"));
    await vi.waitFor(() => expect(reportClientError).toHaveBeenCalledTimes(1));
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toContain("scoring actions");
  });

  it("asks the browser once to keep the site's storage", async () => {
    const persist = vi.fn(async () => true);
    const persisted = vi.fn(async () => false);
    vi.stubGlobal("navigator", { ...navigator, storage: { persist, persisted } });
    requestPersistentStorage();
    requestPersistentStorage();
    await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    expect(persisted).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("reads a full storage as a quota error", () => {
    expect(isQuotaError(new DOMException("full", "QuotaExceededError"))).toBe(true);
    expect(isQuotaError(new Error("other"))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});

describe("device store: never in the way", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("keeps the copies of a match with queued actions when making room", async () => {
    await copiesOf("queued", Date.now());
    await copiesOf("other", Date.now());
    localStorage.setItem("cric_pending_actions_queued", JSON.stringify([{ queueId: "q" }]));
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(await putCopy("match", "m", { id: "m" })).toBe(true);
    expect(await has("queued")).toEqual([true, true, true]);
    expect(await has("other")).toEqual([false, false, false]);
  });

  it("never writes an older copy over a newer one when asked not to", async () => {
    await putCopy("match", "m", { v: "newer" }, 2000);
    expect(await putCopy("match", "m", { v: "older" }, 1000, { onlyIfNewer: true })).toBe(true);
    expect(await getCopy("match", "m", Infinity)).toEqual({ v: "newer" });
    expect(await putCopy("match", "m", { v: "newest" }, 3000, { onlyIfNewer: true })).toBe(true);
    expect(await getCopy("match", "m", Infinity)).toEqual({ v: "newest" });
  });

  it.each([
    ["there is no IndexedDB", () => undefined],
    [
      "opening it throws",
      () => ({ open: () => { throw new DOMException("blocked", "SecurityError"); } }),
    ],
  ])("reads none and saves nothing, without throwing, when %s", async (_, make) => {
    vi.stubGlobal("indexedDB", make());
    expect(await deviceStoreReady()).toBe(false);
    expect(await getCopy("match", "m")).toBeNull();
    expect(await putCopy("match", "m", { id: "m" })).toBe(false);
    expect(await pruneCopies(new Set(), { all: true })).toBe(0);
    await expect(deleteCopy("match", "m")).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("sends a full-storage report made without signal once the phone is back online", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    reportStorageFull("offline report", new DOMException("full", "QuotaExceededError"));
    await new Promise((r) => setTimeout(r, 10));
    expect(reportClientError).not.toHaveBeenCalled();

    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(reportClientError).toHaveBeenCalledTimes(1));
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toContain("offline report");
  });
});

describe("device store: never keeps the scorer waiting", () => {
  /** An IndexedDB whose open never answers (an iPhone back from sleep). */
  const hanging = () => {
    const open = vi.fn(() => new IDBOpenDBRequest());
    vi.stubGlobal("indexedDB", { open });
    return open;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives up an open that does not answer, and does not ask again for a while", async () => {
    const open = hanging();
    const first = deviceStoreReady();
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
    expect(await first).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);

    // The calls behind it come back at once: no second wait, no second open.
    let answered = false;
    void getCopy("match", "m").then(() => (answered = true));
    void putCopy("match", "m", { id: "m" }).then(() => (answered = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(answered).toBe(true);
    expect(await deviceStoreReady()).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);

    // Later it is tried again.
    await vi.advanceTimersByTimeAsync(COOL_OFF_MS);
    void deviceStoreReady();
    expect(open).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
  });

  it("gives up a read that does not answer, and leaves the store alone for a while", async () => {
    // Its own database: the others' is open already.
    vi.stubGlobal("indexedDB", new IDBFactory());
    await putCopy("match", "m", { id: "m" });
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(
      () => new IDBRequest() as never,
    );

    const read = getCopy("match", "m");
    await vi.advanceTimersByTimeAsync(OP_TIMEOUT_MS);
    expect(await read).toBeNull();
    // Not there for now: the next call does not wait on it.
    expect(await deviceStoreReady()).toBe(false);

    // And it works again once the phone's storage does.
    vi.mocked(IDBObjectStore.prototype.get).mockRestore();
    await vi.advanceTimersByTimeAsync(COOL_OFF_MS);
    expect(await getCopy("match", "m")).toEqual({ id: "m" });
  });

  it("takes a write aborted without a reason as a full storage: makes room and tries again", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    await copiesOf("other", Date.now());
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
      throw new DOMException("The transaction was aborted", "AbortError");
    });

    expect(await putCopy("match", "m", { id: "m" })).toBe(true);
    expect(await has("other")).toEqual([false, false, false]);
    expect(await getCopy("match", "m")).toEqual({ id: "m" });
    // Still there for the next call.
    expect(await deviceStoreReady()).toBe(true);
  });
});

describe("device store: a connection the browser dropped", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is opened afresh by the next call, without a wait", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    await putCopy("match", "m", { id: "m" });
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementationOnce(() => {
      throw new DOMException("The database connection is closing.", "InvalidStateError");
    });
    expect(await getCopy("match", "m")).toBeNull();
    // No cool-off for this: the store is there for the very next call.
    expect(await deviceStoreReady()).toBe(true);
    expect(await getCopy("match", "m")).toEqual({ id: "m" });
  });
});

describe("device store: a localStorage that is filling up", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("says nothing while there is plenty of room", () => {
    localStorage.setItem("cric_pending_actions_11111111-2222-4333-8444-555555555555", "[]");
    reportStorageFilling();
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it("tells the server log what fills it, once, before it is full", () => {
    const big = "x".repeat(1_100_000);
    localStorage.setItem("cric_match_cache_11111111-2222-4333-8444-555555555555", big);
    localStorage.setItem("cric_match_cache_22222222-2222-4333-8444-555555555555", big);
    localStorage.setItem("somebody_elses", big);
    reportStorageFilling();
    reportStorageFilling();
    expect(reportClientError).toHaveBeenCalledTimes(1);
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toMatch(
      /^Storage filling: localStorage holds 33\d{5} chars \(cric_match_cache 22\d{5}, somebody_elses 11\d{5}\)$/,
    );
    localStorage.clear();
  });
});
