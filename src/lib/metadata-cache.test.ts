import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDataSource } from "./firebase/datasource";
import { derivedFieldsDataSource } from "./firebase/derived-fields";
import { linkPreview } from "./link-preview";
import {
  cachedForMetadata,
  clearMetadataCache,
  TITLE_TTL_MS,
} from "./metadata-cache";

beforeEach(() => {
  clearMetadataCache();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("cachedForMetadata", () => {
  it("reads once however many prefetches ask", async () => {
    const load = vi.fn(async () => "Rohan");
    for (let i = 0; i < 40; i++) {
      expect(await cachedForMetadata("player:1", load)).toBe("Rohan");
    }
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shares one read between requests arriving together", async () => {
    const load = vi.fn(async () => "Rohan");
    const names = await Promise.all(
      Array.from({ length: 22 }, () => cachedForMetadata("player:1", load)),
    );
    expect(new Set(names)).toEqual(new Set(["Rohan"]));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps separate documents apart", async () => {
    await cachedForMetadata("player:1", async () => "Rohan");
    expect(await cachedForMetadata("player:2", async () => "Omkar")).toBe(
      "Omkar",
    );
  });

  it("reads again once the value has expired", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => "Rohan");
    await cachedForMetadata("player:1", load);
    vi.advanceTimersByTime(TITLE_TTL_MS + 1);
    await cachedForMetadata("player:1", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("takes the expiry from the value", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => ({ status: "live" }));
    const ttl = (m: { status: string }) => (m.status === "live" ? 1000 : 9000);
    await cachedForMetadata("match:1", load, ttl);
    vi.advanceTimersByTime(1001);
    await cachedForMetadata("match:1", load, ttl);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not remember a document that was not found", async () => {
    const load = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("Rohan");
    expect(await cachedForMetadata("player:1", load)).toBeNull();
    expect(await cachedForMetadata("player:1", load)).toBe("Rohan");
  });

  it("does not remember a failure, and the next request can read", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce("Rohan");
    await expect(cachedForMetadata("player:1", load)).rejects.toThrow();
    expect(await cachedForMetadata("player:1", load)).toBe("Rohan");
  });
});

/** Whoever gives a team a new name has just seen its page, and sends the link next. */
describe("a name that was changed", () => {
  it("is in the next title and link preview, by whichever address the page is known", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "team-1", name: "Lions" }],
      users: [{ id: "user-1", full_name: "Asha Roa", username: "asha" }],
    });
    const titles = () =>
      Promise.all([
        cachedForMetadata("team:team-1", async () => (await ds.getById("teams", "team-1"))?.name),
        ...["user-1", "@asha"].map((id) => cachedForMetadata(`player-meta:${id}`, async () => (await ds.getById("users", "user-1"))?.full_name)),
      ]);
    expect(await titles()).toEqual(["Lions", "Asha Roa", "Asha Roa"]);
    const saves = derivedFieldsDataSource(ds);
    await saves.update("teams", "team-1", { name: "Harbour Lions" });
    await saves.update("users", "user-1", { full_name: "Asha Rao" });
    expect(await titles()).toEqual(["Harbour Lions", "Asha Rao", "Asha Rao"]);
  });

  it("is forgotten for the pages when it was saved in the phone app: routes are built with a copy of this module", async () => {
    await cachedForMetadata("team:team-1", async () => "Lions");
    vi.resetModules();
    const inRoutes = await import("./metadata-cache");
    inRoutes.forgetMetadata("team-1");
    expect(await cachedForMetadata("team:team-1", async () => "Harbour Lions")).toBe("Harbour Lions");
  });

  it("has a picture of its own: the old one is kept for a day on the way", () => {
    const picture = (title: string) => linkPreview({ title, description: "", url: "https://x.test/teams/1" }).twitter?.images;
    expect(picture("Lions & Co")).toEqual(["https://x.test/teams/1/og?v=Lions%20%26%20Co"]);
    expect(picture("Harbour Lions")).not.toEqual(picture("Lions & Co"));
  });
});

/**
 * A prefetch runs `generateMetadata`, and a page cannot tell it is one, so a
 * title read outside the cache costs a read for every link in view. This is
 * what the cost tests cannot see: they call the code, not the browser.
 */
describe("generateMetadata on prefetched pages", () => {
  const pages = execFileSync("git", ["ls-files", "src/app"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\/(page|layout)\.tsx$/.test(f))
    .filter((f) => readFileSync(f, "utf8").includes("generateMetadata"))
    // Its title depends on who looks, and only who reads the reports is given a link to it.
    .filter((f) => f !== "src/app/reports/page.tsx");

  it("finds the pages to check", () => {
    expect(pages.length).toBeGreaterThanOrEqual(5);
  });

  it.each(pages)("%s reads through cachedForMetadata", (file) => {
    expect(readFileSync(file, "utf8")).toContain("cachedForMetadata(");
  });
});
