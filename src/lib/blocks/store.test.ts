// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import {
  BLOCKS,
  BlockLimitError,
  MAX_BLOCKS,
  blockersOf,
  hasBlocked,
  readBlocks,
  renameInBlocks,
  setBlock,
} from "./store";

let ds: MemoryDataSource;

beforeEach(() => {
  ds = new MemoryDataSource({});
});

describe("whom somebody blocked", () => {
  it("is one document of theirs, each person in it once", async () => {
    expect(await readBlocks(ds, "me")).toEqual([]);
    await setBlock(ds, "me", "a", true);
    expect(await setBlock(ds, "me", "b", true)).toEqual(["a", "b"]);
    expect(await setBlock(ds, "me", "b", true)).toEqual(["a", "b"]);
    expect(await ds.getById(BLOCKS, "me")).toMatchObject({ user_id: "me", ids: ["a", "b"] });
    expect(await hasBlocked(ds, "me", "a")).toBe(true);
    expect(await hasBlocked(ds, "a", "me")).toBe(false);
  });

  it("is undone, and leaves nothing behind when it was the last", async () => {
    await setBlock(ds, "me", "a", true);
    await setBlock(ds, "me", "b", true);
    expect(await setBlock(ds, "me", "a", false)).toEqual(["b"]);
    expect(await hasBlocked(ds, "me", "a")).toBe(false);
    expect(await setBlock(ds, "me", "never", false)).toEqual(["b"]);
    expect(await setBlock(ds, "me", "b", false)).toEqual([]);
    expect(await ds.getById(BLOCKS, "me")).toBeNull();
    expect(await setBlock(ds, "me", "b", false)).toEqual([]);
  });

  it("holds five hundred, and says so", async () => {
    const ids = Array.from({ length: MAX_BLOCKS }, (_, i) => `p${i}`);
    await ds.insert(BLOCKS, [{ id: "me", user_id: "me", ids }]);
    await expect(setBlock(ds, "me", "one more", true)).rejects.toThrow(BlockLimitError);
    // One of those there is no more.
    expect(await setBlock(ds, "me", "p7", true)).toHaveLength(MAX_BLOCKS);
    expect(await setBlock(ds, "me", "p7", false)).toHaveLength(MAX_BLOCKS - 1);
  });
});

describe("who blocked somebody", () => {
  it("costs one read, however many are asked about and when nobody did", async () => {
    expect(await blockersOf(ds, "captain")).toEqual(new Set());
    expect(ds.billedReads).toBe(1);
    await setBlock(ds, "a", "captain", true);
    await setBlock(ds, "b", "somebody", true);
    expect(await blockersOf(ds, "captain")).toEqual(new Set(["a"]));
  });
});

describe("a player who has become another", () => {
  it("stays blocked, once, and nobody comes to block themselves", async () => {
    await setBlock(ds, "me", "guest", true);
    await setBlock(ds, "me", "account", true);
    await setBlock(ds, "other", "guest", true);
    await setBlock(ds, "account", "guest", true);
    await setBlock(ds, "account", "third", true);
    await renameInBlocks(ds, "guest", "account");
    expect(await readBlocks(ds, "me")).toEqual(["account"]);
    expect(await readBlocks(ds, "other")).toEqual(["account"]);
    expect(await readBlocks(ds, "account")).toEqual(["third"]);
  });
});
