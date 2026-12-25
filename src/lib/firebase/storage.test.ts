// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

interface Saved {
  key: string;
  contentType?: string;
  cacheControl?: string;
}
const saved = vi.hoisted(() => new Map<string, Saved>());
/** What storage answers for a file there is none of. */
const missing = () => Object.assign(new Error("No such object"), { code: 404 });
vi.mock("./admin", () => ({
  getAdminStorage: () => ({
    bucket: () => ({
      deleteFiles: async ({ prefix }: { prefix: string }) => {
        for (const path of saved.keys()) if (path.startsWith(prefix)) saved.delete(path);
      },
      file: (path: string) => ({
        path,
        exists: async () => [saved.has(path)],
        save: async (
          _bytes: Buffer,
          options: {
            metadata: { metadata: { firebaseStorageDownloadTokens: string } };
          },
        ) => {
          if (path.includes("broken")) throw new Error("no room");
          saved.set(path, {
            key: options.metadata.metadata.firebaseStorageDownloadTokens,
          });
        },
        getMetadata: async () => {
          const file = saved.get(path);
          if (!file) throw missing();
          const { key, ...about } = file;
          return [{ ...about, metadata: { firebaseStorageDownloadTokens: key } }];
        },
        // As Google's: told anything about the copy, it takes over nothing else.
        copy: async (
          to: { path: string },
          { metadata, ...about }: Omit<Saved, "key"> & { metadata: { firebaseStorageDownloadTokens: string } },
        ) => {
          if (path.includes("broken")) throw new Error("no room");
          if (!saved.has(path)) throw missing();
          saved.set(to.path, { key: metadata.firebaseStorageDownloadTokens, ...about });
        },
        delete: async ({ ignoreNotFound }: { ignoreNotFound: boolean }) => {
          if (!saved.delete(path) && !ignoreNotFound) throw missing();
        },
      }),
    }),
  }),
}));

import { storage } from "./storage";

beforeEach(() => saved.clear());

describe("an uploaded file's link", () => {
  it("carries the key the file was saved with, or nobody could open it", async () => {
    // Each `from` is a folder of its own, as the server actions write it.
    const { data, error } = await storage
      .from("team-logos")
      .upload("t1/logo-1.png", new Uint8Array([1]), { upsert: true });
    expect(error).toBeNull();
    const url = new URL(data!.publicUrl);
    expect(url.pathname).toContain(encodeURIComponent("team-logos/t1/logo-1.png"));
    expect(url.searchParams.get("token")).toBe(
      saved.get("team-logos/t1/logo-1.png")!.key,
    );
    expect(url.searchParams.get("token")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("is not given for a file that was not saved", async () => {
    const res = await storage
      .from("team-logos")
      .upload("t1/broken.png", new Uint8Array([1]), { upsert: true });
    expect(res).toEqual({ data: null, error: { message: "no room" } });
  });
});

it("deletes all of somebody's files, and nobody else's", async () => {
  const theirs = ["user-avatars/u1/a.jpg", "user-avatars/u1/b.jpg"];
  // What was taken off because of a report stays its time.
  const others = ["user-avatars/u11/a.jpg", "team-logos/u1/a.png", "kept/user-avatars/u1/c.jpg"];
  for (const path of [...theirs, ...others]) saved.set(path, { key: "t" });
  await storage.from("user-avatars").removeAll("u1");
  expect([...saved.keys()]).toEqual(others);
});

describe("a file that is moved", () => {
  const [here, there] = ["user-avatars/u1/a.jpg", "kept/user-avatars/u1/a.jpg"];
  const away = () => storage.move(here, there, "new", { cacheControl: "no-store" });
  beforeEach(() => saved.set(here, { key: "old", contentType: "image/jpeg", cacheControl: "public" }));

  it("is still the picture it was, under another key, and gone from where it was", async () => {
    const link = new URL((await away())!);
    expect(link.pathname).toContain(encodeURIComponent(there));
    expect(link.searchParams.get("token")).toBe("new");
    expect([...saved]).toEqual([[there, { key: "new", contentType: "image/jpeg", cacheControl: "no-store" }]]);
  });

  it("can be moved again, by whoever did not hear that it was", async () => {
    const link = await away();
    expect(await away()).toBe(link);
    // Two at the same moment: the other was faster.
    saved.set(here, { key: "old", contentType: "image/jpeg" });
    expect(await Promise.all([away(), away()])).toEqual([link, link]);
    expect([...saved.keys()]).toEqual([there]);
  });

  it("is told from one that was never there, or is another", async () => {
    saved.delete(here);
    expect(await away()).toBeNull();
    saved.set(there, { key: "another's" });
    expect(await away()).toBeNull();
    expect(saved.get(there)).toEqual({ key: "another's" });
  });

  it("stays where it is when storage does not answer, and says so", async () => {
    saved.set("user-avatars/u1/broken.jpg", { key: "old" });
    await expect(storage.move("user-avatars/u1/broken.jpg", there, "new")).rejects.toThrow("no room");
    expect(saved.has("user-avatars/u1/broken.jpg")).toBe(true);
  });
});
