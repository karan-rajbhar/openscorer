import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { AUCTION_POOL } from "~/lib/auction/types";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { ensureOwnProfile } from "~/lib/firebase/rpc/profiles";
import { serverClientFor } from "~/lib/firebase/server-client";
import { removeProfilePhoto, updateProfilePhoto } from "./actions";

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0];
const GOOGLE = "https://lh3.googleusercontent.com/a/me";
const urlOf = (path: string) =>
  `https://files.example/v0/b/x/o/${encodeURIComponent(`user-avatars/${path}`)}?alt=media`;

const upload = vi.fn(async (_path: string) => ({ data: {}, error: null }));
const remove = vi.fn(async (_paths: string[]) => ({ data: [], error: null }));
const setPhotoUrl = vi.fn(async () => undefined);
let ds: MemoryDataSource;
let uid = 0;
let me: AppUser;

function signIn(user: AppUser | null) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () => user,
    setPhotoUrl,
    storage: {
      from: () => ({
        upload,
        remove,
        getPublicUrl: (path: string) => ({ data: { publicUrl: urlOf(path) } }),
      }),
    } as never,
  });
}

const photo = (bytes: number[]) =>
  new File([new Uint8Array(bytes)], "me.jpg", { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  me = {
    id: `u${++uid}`,
    email: "me@gmail.com",
    phone: null,
    user_metadata: { full_name: "Asha", avatar_url: GOOGLE },
  };
  ds = new MemoryDataSource({
    users: [
      { id: me.id, full_name: "Asha", username: "asha", avatar_url: GOOGLE },
    ],
  });
  signIn(me);
});

const profile = () => ds.getById("users", me.id);

describe("profile photo", () => {
  it("is stored under the player's own folder and survives the next sign-in", async () => {
    const res = await updateProfilePhoto(photo(JPEG));
    expect(res.error).toBeNull();
    expect(upload.mock.calls[0]![0]).toMatch(
      new RegExp(`^${me.id}/\\d+\\.jpg$`),
    );
    expect(setPhotoUrl).toHaveBeenCalledWith(me.id, res.url);

    await ensureOwnProfile(ds, me);
    expect((await profile())?.avatar_url).toBe(res.url);
  });

  it("deletes the file it replaces, and never someone else's or Google's", async () => {
    await updateProfilePhoto(photo(JPEG));
    expect(remove).not.toHaveBeenCalled();
    await ds.update("users", me.id, { avatar_url: urlOf("other/1.jpg") });
    await updateProfilePhoto(photo(JPEG));
    expect(remove).not.toHaveBeenCalled();
    await ds.update("users", me.id, { avatar_url: urlOf(`${me.id}/1.jpg`) });
    await updateProfilePhoto(photo(JPEG));
    expect(remove).toHaveBeenCalledWith([`${me.id}/1.jpg`]);
  });

  it("stays removed at the next sign-in", async () => {
    expect((await removeProfilePhoto()).error).toBeNull();
    await ensureOwnProfile(ds, me);
    expect((await profile())?.avatar_url).toBeNull();
    expect(setPhotoUrl).toHaveBeenCalledWith(me.id, null);
  });

  it("follows Google's picture until the player chooses", async () => {
    const newer = `${GOOGLE}-2`;
    await ensureOwnProfile(ds, {
      ...me,
      user_metadata: { ...me.user_metadata, avatar_url: newer },
    });
    expect((await profile())?.avatar_url).toBe(newer);
  });

  it("is the one an auction shows, once the old file is gone", async () => {
    const card = (id: string, avatar_url: string | null) => ({
      id,
      name: `The auction's ${id}`,
      username: null,
      avatar_url,
      role: null,
      batting_hand: null,
      bowling_style: null,
      category_id: "gold",
      base_price: 500,
      stats: null,
    });
    const old = urlOf(`${me.id}/1.jpg`);
    await ds.update("users", me.id, { avatar_url: old });
    const pool = (id: string, ids: string[]) => ({
      id,
      players: ids.map((p) => card(p, p === me.id ? old : null)),
      player_ids: ids,
      version: 3,
      updated_at: null,
    });
    await ds.insert(AUCTION_POOL, [
      pool("mine", ["other", me.id]),
      pool("not-mine", ["other"]),
    ]);

    const { url } = await updateProfilePhoto(photo(JPEG));
    expect(await ds.getById(AUCTION_POOL, "mine")).toMatchObject({
      // Everything the organiser set stays.
      players: [card("other", null), card(me.id, url)],
      player_ids: ["other", me.id],
      version: 4,
    });
    expect(await ds.getById(AUCTION_POOL, "not-mine")).toMatchObject({
      version: 3,
    });

    await removeProfilePhoto();
    expect(await ds.getById(AUCTION_POOL, "mine")).toMatchObject({
      players: [card("other", null), card(me.id, null)],
    });
  });

  it("refuses SVG, other files, large ones and signed-out callers", async () => {
    const svg = Array.from(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"));
    expect((await updateProfilePhoto(photo(svg))).error).toBeTruthy();
    expect((await updateProfilePhoto(photo([1, 2, 3]))).error).toBeTruthy();
    const big = photo([...JPEG, ...new Array<number>(512 * 1024).fill(0)]);
    expect((await updateProfilePhoto(big)).error).toContain("too large");
    signIn(null);
    expect((await updateProfilePhoto(photo(JPEG))).error).toContain("signed in");
    expect((await removeProfilePhoto()).error).toContain("signed in");
    expect(upload).not.toHaveBeenCalled();
  });

  it("stops an account that keeps uploading", async () => {
    for (let i = 0; i < 40; i++) await updateProfilePhoto(photo(JPEG));
    expect((await updateProfilePhoto(photo(JPEG))).error).toContain("today's limit");
  });
});

describe("a new account", () => {
  it("shows nothing of its email: the handle comes from the name", async () => {
    const res = await ensureOwnProfile(ds, {
      id: "fresh",
      email: "private.address99@gmail.com",
      phone: null,
      user_metadata: { full_name: "Ravi Kumar" },
      provider: "google.com",
    });
    expect(res).toMatchObject({ action: "created", username: "ravi_kumar" });
    expect(JSON.stringify(await ds.getById("users", "fresh"))).not.toContain(
      "private",
    );
  });
});
