// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { ACCOUNT_USAGE } from "~/lib/firebase/rpc/allowance";
import { serverClientFor } from "~/lib/firebase/server-client";
import { serializableFirestore } from "~/test/serializable-firestore";

const state: { ds: MemoryDataSource } = { ds: new MemoryDataSource() };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () =>
    serverClientFor({
      ds: state.ds,
      db: null,
      getUser: async () =>
        ({ id: "owner", email: null, phone: null, user_metadata: {} }) as AppUser,
    }),
}));
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));
const publishOverlayCommand = vi.hoisted(() => vi.fn());
vi.mock("~/lib/firebase/overlay-control", () => ({ publishOverlayCommand }));

import {
  createStreamChannel,
  getClubStreamChannels,
  putMatchOnChannel,
} from "./actions";

const logo = (id: string, slots: string[]) => ({
  id,
  name: `Sponsor ${id}`,
  logo_url: `https://s/${id}.webp`,
  slots,
});

beforeEach(() => {
  vi.clearAllMocks();
  publishOverlayCommand.mockResolvedValue(true);
  const ds = new MemoryDataSource({
    clubs: [
      { id: "C1", owner_id: "owner", sponsors: [logo("a", ["corner"]), logo("b", ["break"])] },
    ],
    matches: [{ id: "m1", created_by: "owner", club_id: "C1", tournament_id: null }],
    stream_channels: [{ id: "ch", club_id: "C1", owner_id: null, name: "Main ground", match_id: null }],
  });
  // One transaction at a time, as Firestore's; a write takes a moment.
  Object.assign(ds, { firestore: serializableFirestore(ds) });
  const insert = ds.insert.bind(ds);
  ds.insert = async (...args) => {
    await new Promise((done) => setTimeout(done, 3));
    return insert(...args);
  };
  state.ds = ds;
});

describe("a match put on a ground's link", () => {
  it("has its sponsors on the picture, though nobody opens the control room", async () => {
    expect((await putMatchOnChannel("ch", "m1")).data).toMatchObject({ match_id: "m1" });
    // Without an id: the control room keeps its last confirmation.
    expect(publishOverlayCommand.mock.calls).toEqual([
      [
        "m1",
        {
          type: "SET_SPONSORS",
          sponsors: [{ id: "a", name: "Sponsor a", logoUrl: "https://s/a.webp" }],
        },
      ],
    ]);
  });

  it("keeps those it has, and none where somebody took them off", async () => {
    for (const sponsors of [[{ id: "x", name: "Bay Print" }], []]) {
      await state.ds.insert("overlay_state", [{ id: "m1", match_id: "m1", scene: { sponsors } }]);
      await putMatchOnChannel("ch", null);
      expect((await putMatchOnChannel("ch", "m1")).error).toBeNull();
    }
    expect(publishOverlayCommand).not.toHaveBeenCalled();
  });

  it("is on it all the same when the sponsors do not get there", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    publishOverlayCommand.mockRejectedValue(new Error("no answer"));
    expect(await putMatchOnChannel("ch", "m1")).toEqual({
      data: expect.objectContaining({ match_id: "m1" }),
      error: null,
    });
    expect((await state.ds.getById("stream_channels", "ch"))!.match_id).toBe("m1");
    expect(said).toHaveBeenCalled();
    said.mockRestore();
  });

  it("asks for no sponsors when it is taken off, or was refused", async () => {
    await putMatchOnChannel("ch", null);
    expect((await putMatchOnChannel("ch", "nope")).error).toBe("Match not found");
    expect(publishOverlayCommand).not.toHaveBeenCalled();
  });
});

describe("a new link, on a weak signal", () => {
  const REQUEST = "1766000000000_ab12cd3";
  const names = async () => (await getClubStreamChannels("C1")).data!.map((l) => l.name);

  it("is one for one request, however often it is sent", async () => {
    const answers = await Promise.all([
      createStreamChannel("C1", "Nets", REQUEST),
      createStreamChannel("C1", "Nets", REQUEST),
    ]);
    answers.push(await createStreamChannel("C1", "Nets", REQUEST));
    expect(answers.map((a) => a.error)).toEqual([null, null, null]);
    expect(new Set(answers.map((a) => a.data!.id)).size).toBe(1);
    expect(answers[2]!.data).toEqual({ id: answers[0]!.data!.id, name: "Nets", club_id: "C1", owner_id: null, match_id: null });
    expect(await names()).toEqual(["Main ground", "Nets"]);
    // Counted once for the day too.
    expect(JSON.stringify(await state.ds.query(ACCOUNT_USAGE, []))).toContain('"entry":1');
  });

  it("is another each time the site asks, which sends no request id", async () => {
    await createStreamChannel("C1", "Nets");
    await createStreamChannel("C1", "Nets");
    expect(await names()).toEqual(["Main ground", "Nets", "Nets"]);
  });

  it("is none with an id that is none", async () => {
    expect((await createStreamChannel("C1", "Nets", "../x")).error).toBe("Something went wrong. Try again");
    expect(await names()).toEqual(["Main ground"]);
  });
});
