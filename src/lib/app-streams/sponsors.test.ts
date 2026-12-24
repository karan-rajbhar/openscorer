import { afterEach, describe, expect, it, vi } from "vitest";
import { sendPhoto } from "../../../mobile/src/data/photos";
import { cleanName, editsWith, whereShown } from "../../../mobile/src/streams/sponsors";
import type { Sponsor } from "~/lib/firebase/types";
import { overlayPatchOf } from "~/lib/overlay-state";

const sponsor = (id: string, slots: Sponsor["slots"] = ["corner"]): Sponsor => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots });
const list = [sponsor("a"), sponsor("b", ["break", "corner"]), sponsor("c", [])];

describe("where a sponsor shows", () => {
  it("is on the stream, or nowhere", () => {
    expect(list.map((_, i) => whereShown(list, i))).toEqual(["On the stream", "On the stream", "Not shown"]);
  });

  it("says so when a stream does not take that many", () => {
    const many = Array.from({ length: 14 }, (_, i) => sponsor(`s${i}`, i === 0 ? [] : ["corner"]));
    // As many as the overlay takes: the rest is cut off there.
    const patch = overlayPatchOf({ id: "1", timestamp: 1, type: "SET_SPONSORS", sponsors: many.map((s) => ({ id: s.id, name: s.name, logoUrl: s.logo_url })) }, 1);
    expect(patch?.scene?.sponsors).toHaveLength(12);
    expect(whereShown(many, 12)).toBe("On the stream");
    expect(whereShown(many, 13)).toBe("Not shown: a stream shows the first 12");
  });
});

describe("a change to one of them", () => {
  it("sends every sponsor once, in the new order", () => {
    expect(editsWith(list, "c", { name: "Bay Print", shown: true, at: 0 })).toEqual([
      { id: "c", name: "Bay Print", slots: ["corner"] },
      { id: "a", name: "Sponsor a", slots: ["corner"] },
      { id: "b", name: "Sponsor b", slots: ["break", "corner"] },
    ]);
    expect(editsWith(list, "a", { name: "Sponsor a", shown: true, at: 2 }).map((e) => e.id)).toEqual(["b", "c", "a"]);
  });

  it("leaves the places that nothing shows as they came", () => {
    expect(editsWith(list, "b", { name: "Sponsor b", shown: false, at: 1 })[1]).toEqual({ id: "b", name: "Sponsor b", slots: ["break"] });
  });
});

it("a name is sent as the server writes it", () => {
  expect(cleanName("  Bay \n Print ")).toBe("Bay Print");
});

describe("a logo on its way", () => {
  afterEach(() => vi.unstubAllGlobals());
  const cut = { uri: "file:///logo.webp", bytes: new Uint8Array([1, 2]), type: "image/webp" as const };
  const send = (answer: () => Promise<Response>) => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(answer);
    vi.stubGlobal("fetch", fetchMock);
    return { fetchMock, problem: sendPhoto({ kind: "sponsor", scope: "tournament", id: "t-1", name: "Ash & Sons", slots: ["corner"], request: "17_ab" }, cut) };
  };

  it("has its name with it, and the id of the request, which may be sent twice", async () => {
    const { fetchMock, problem } = send(async () => Response.json({ url: "https://s/new", error: null }));
    expect(await problem).toBeNull();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/app/photo/sponsor?id=t-1&scope=tournament&name=Ash%20%26%20Sons&slots=corner&request_id=17_ab");
    expect(init.body).toBe(cut.bytes);
  });

  it("is called a logo when it does not get there", async () => {
    expect(await send(async () => new Response("", { status: 502 })).problem).toBe("Could not save the logo. Try again.");
    expect(await send(async () => new Response("", { status: 401 })).problem).toBe("Sign in again to change the logo.");
  });
});
