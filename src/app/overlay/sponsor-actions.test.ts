// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { pngOf } from "~/test/pictures";
import { serializableFirestore } from "~/test/serializable-firestore";

const state: { ds: MemoryDataSource; uid: string | null } = {
  ds: new MemoryDataSource(),
  uid: null,
};
const uploads: { folder: string; path: string; options: unknown }[] = [];

const storage = {
  from(folder: string) {
    return {
      upload: async (path: string, _body: unknown, options: unknown) => {
        uploads.push({ folder, path, options });
        const publicUrl = `https://storage.example/${folder}/${path}`;
        return {
          data: { path, fullPath: `${folder}/${path}`, publicUrl },
          error: null,
        };
      },
      remove: async (paths: string[]) => ({ data: paths, error: null }),
    };
  },
};

vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () =>
    serverClientFor({
      ds: state.ds,
      db: null,
      getUser: async () =>
        state.uid
          ? ({ id: state.uid, email: null, phone: null, user_metadata: {} } as AppUser)
          : null,
      storage: storage as never,
    }),
}));
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));

import {
  deleteSponsorLogo,
  getMatchSponsors,
  getSponsorLogos,
  saveSponsorLogos,
  uploadSponsorLogo,
} from "./sponsor-actions";

const PNG = pngOf(512, 256);

function form(fields: Record<string, string | string[]>, file?: Blob) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const value of Array.isArray(v) ? v : [v]) f.append(k, value);
  }
  if (file) f.set("file", file);
  return f;
}

const fields = { scope: "club", scopeId: "C1", name: "Acme", slots: ["corner"] };

beforeEach(() => {
  uploads.length = 0;
  state.uid = "owner";
  state.ds = new MemoryDataSource({
    clubs: [{ id: "C1", owner_id: "owner" }],
    matches: [{ id: "m1", club_id: "C1", tournament_id: null }],
  });
});

describe("sponsor logo actions", () => {
  it("uploads to the public sponsor folder with long cache headers", async () => {
    const res = await uploadSponsorLogo(
      form(fields, new Blob([PNG], { type: "image/png" })),
    );
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
    expect(uploads).toEqual([
      {
        folder: "sponsor-logos",
        path: expect.stringMatching(/^club\/C1\/[\w-]+\.png$/),
        options: expect.objectContaining({
          contentType: "image/png",
          cacheControl: "public, max-age=31536000, immutable",
        }),
      },
    ]);
    // The control room picks them up for the club's matches.
    expect((await getMatchSponsors("m1")).sponsors).toEqual(res.data);
  });

  it("refuses non-admins, oversized files and scripted SVGs", async () => {
    state.uid = "fan";
    expect(
      (await uploadSponsorLogo(form(fields, new Blob([PNG])))).error,
    ).toMatch(/club admins/);

    state.uid = "owner";
    const big = new Uint8Array(1_000_001);
    big.set(PNG);
    expect((await uploadSponsorLogo(form(fields, new Blob([big])))).error).toBe(
      "Logos must be 1 MB or smaller",
    );
    const svg = new Blob(['<svg><script>alert(1)</script></svg>'], {
      type: "image/png",
    });
    expect((await uploadSponsorLogo(form(fields, svg))).error).toMatch(
      /scripts/,
    );
    expect((await uploadSponsorLogo(form(fields))).error).toBe(
      "Choose a logo file",
    );
    expect(uploads).toEqual([]);
  });
});

describe("sponsor logo actions on a weak signal, and with others at it too", () => {
  const REQUEST = "1766000000000_ab12cd3";
  const logo = () => new Blob([PNG], { type: "image/png" });
  const add = (more: Record<string, string | string[]> = {}) =>
    uploadSponsorLogo(form({ ...fields, ...more }, logo()));
  const names = async () =>
    (await getSponsorLogos("club", "C1")).data!.map((s) => s.name);

  beforeEach(() => {
    const { ds } = state;
    // Its transactions run one at a time, as Firestore's do; a write takes
    // a moment, so that who comes second reads before the first has written.
    Object.assign(ds, { firestore: serializableFirestore(ds) });
    const update = ds.update.bind(ds);
    ds.update = async (...args) => {
      await new Promise((done) => setTimeout(done, 3));
      return update(...args);
    };
  });

  it("adds one sponsor for one request, however often it is sent", async () => {
    const answers = await Promise.all([
      add({ request_id: REQUEST }),
      add({ request_id: REQUEST }),
    ]);
    expect(answers.map((a) => a.error)).toEqual([null, null]);
    expect((await add({ request_id: REQUEST })).data).toHaveLength(1);
    expect(await names()).toEqual(["Acme"]);
    expect(uploads).toHaveLength(1);
  });

  it("adds another each time the site asks, which sends no request id", async () => {
    await add();
    await add();
    expect(await names()).toEqual(["Acme", "Acme"]);
  });

  it("loses nobody when two add within the same seconds", async () => {
    await Promise.all([add({ name: "Acme" }), add({ name: "Bay Print" })]);
    expect((await names()).sort()).toEqual(["Acme", "Bay Print"]);
  });

  it("loses nobody who is added while another is moved or removed", async () => {
    const first = (await add()).data![0]!;
    const [, moved] = await Promise.all([
      add({ name: "Bay Print" }),
      saveSponsorLogos("club", "C1", [
        { id: first.id, name: "Acme Paints", slots: [] },
      ]),
    ]);
    // It came second: the list was another by then, and it says so.
    expect(moved.error).toBe(
      "Somebody else changed them just now. This is how they are.",
    );
    await Promise.all([
      deleteSponsorLogo("club", "C1", first.id),
      add({ name: "Crest Dairy" }),
    ]);
    expect((await names()).sort()).toEqual(["Bay Print", "Crest Dairy"]);
  });

  it("refuses an id that is none", async () => {
    expect((await add({ request_id: "../x" })).error).toBe(
      "Something went wrong. Try again",
    );
    expect(await names()).toEqual([]);
  });
});
