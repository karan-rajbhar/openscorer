import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearShortlists,
  shortlistOf,
  toggleShortlisted,
  watchShortlists,
} from "./shortlist";

const KEY = "cric-auction-shortlists";

describe("an owner's shortlist", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    clearShortlists();
  });

  it("marks a player and takes the mark off, each auction its own", () => {
    toggleShortlisted("a1", "p1");
    toggleShortlisted("a1", "p2");
    toggleShortlisted("a2", "p9");
    expect(shortlistOf("a1")).toEqual(["p1", "p2"]);
    expect(shortlistOf("a2")).toEqual(["p9"]);
    toggleShortlisted("a1", "p1");
    expect(shortlistOf("a1")).toEqual(["p2"]);
  });

  it("keeps the auctions marked last, and none that is empty", () => {
    for (const id of ["a1", "a2", "a3", "a4"]) toggleShortlisted(id, "p");
    expect(shortlistOf("a1")).toEqual([]);
    expect(shortlistOf("a2")).toEqual(["p"]);
    toggleShortlisted("a4", "p");
    expect(localStorage.getItem(KEY)).not.toContain("a4");
  });

  it("tells whoever is watching, until they stop", () => {
    const told = vi.fn();
    const stop = watchShortlists(told);
    toggleShortlisted("a1", "p1");
    expect(told).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    expect(told).toHaveBeenCalledTimes(2);
    stop();
    toggleShortlisted("a1", "p2");
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("clears on sign-out", () => {
    toggleShortlisted("a1", "p1");
    clearShortlists();
    expect(shortlistOf("a1")).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("ignores broken or foreign data", () => {
    localStorage.setItem(KEY, "not json");
    expect(shortlistOf("a1")).toEqual([]);
    localStorage.setItem(
      KEY,
      '[null,{"auction":"a1","players":[1,"p1"]},{"auction":2}]',
    );
    expect(shortlistOf("a1")).toEqual(["p1"]);
  });

  it("lasts until the page closes when the storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    toggleShortlisted("a1", "p1");
    toggleShortlisted("a1", "p2");
    expect(shortlistOf("a1")).toEqual(["p1", "p2"]);
  });
});
