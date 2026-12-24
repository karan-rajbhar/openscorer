// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const saved = vi.hoisted(() => new Map<string, string>());
vi.mock("./admin", () => ({
  getAdminStorage: () => ({
    bucket: () => ({
      deleteFiles: async ({ prefix }: { prefix: string }) => {
        for (const path of saved.keys()) if (path.startsWith(prefix)) saved.delete(path);
      },
      file: (path: string) => ({
        exists: async () => [saved.has(path)],
        save: async (
          _bytes: Buffer,
          options: {
            metadata: { metadata: { firebaseStorageDownloadTokens: string } };
          },
        ) => {
          if (path.includes("broken")) throw new Error("no room");
          saved.set(
            path,
            options.metadata.metadata.firebaseStorageDownloadTokens,
          );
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
      saved.get("team-logos/t1/logo-1.png"),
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
  const others = ["user-avatars/u11/a.jpg", "team-logos/u1/a.png"];
  for (const path of [...theirs, ...others]) saved.set(path, "t");
  await storage.from("user-avatars").removeAll("u1");
  expect([...saved.keys()]).toEqual(others);
});
