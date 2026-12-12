import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteCopy,
  deviceStoreReady,
  getCopy,
  isQuotaError,
  MAX_KEPT_MATCHES,
  pruneCopies,
  putCopy,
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
