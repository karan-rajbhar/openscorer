import { afterEach, describe, expect, it, vi } from "vitest";
import { sendPhoto } from "../../../mobile/src/data/photos";
import { cameThrough, cleanName, editsWith, inCorner, MOST_SPONSORS, whereShown } from "../../../mobile/src/streams/sponsors";
import type { Sponsor } from "~/lib/firebase/types";
import { MAX_SPONSORS } from "~/lib/overlay/sponsors";
import { overlayPatchOf } from "~/lib/overlay-state";

const sponsor = (id: string, slots: Sponsor["slots"] = ["corner"]): Sponsor => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots });
const list = [sponsor("a"), sponsor("b", ["break", "corner"]), sponsor("c", [])];

describe("where a sponsor shows", () => {
  it("is the corner of the picture, or nowhere", () => {
    expect(list.map((_, i) => whereShown(list, i))).toEqual(["In the corner", "In the corner", "Not shown"]);
    expect(list.map(inCorner)).toEqual([true, true, false]);
  });

  it("says so when a stream does not take that many", () => {
    const many = Array.from({ length: 14 }, (_, i) => sponsor(`s${i}`, i === 0 ? [] : ["corner"]));
    // As many as the overlay takes: the rest is cut off there.
    const patch = overlayPatchOf({ id: "1", timestamp: 1, type: "SET_SPONSORS", sponsors: many.map((s) => ({ id: s.id, name: s.name, logoUrl: s.logo_url })) }, 1);
    expect(patch?.scene?.sponsors).toHaveLength(12);
    expect(whereShown(many, 12)).toBe("In the corner");
    expect(whereShown(many, 13)).toBe("Not shown: a stream takes 12");
  });

  it("is kept in as many as the server keeps", () => {
    expect(MOST_SPONSORS).toBe(MAX_SPONSORS);
  });
});

describe("a change to one of them", () => {
  it("sends every sponsor once, in the new order", () => {
    expect(editsWith(list, "c", { name: "Bay Print", corner: true, at: 0 })).toEqual([
      { id: "c", name: "Bay Print", slots: ["corner"] },
      { id: "a", name: "Sponsor a", slots: ["corner"] },
      { id: "b", name: "Sponsor b", slots: ["break", "corner"] },
    ]);
    expect(editsWith(list, "a", { name: "Sponsor a", corner: true, at: 2 }).map((e) => e.id)).toEqual(["b", "c", "a"]);
  });

  it("leaves what the website says of its other places", () => {
    expect(editsWith(list, "b", { name: "Sponsor b", corner: false, at: 1 })[1]).toEqual({ id: "b", name: "Sponsor b", slots: ["break"] });
  });
});

describe("a try whose answer was lost", () => {
  it("is found by its name, not by one that was there before", () => {
    expect(cameThrough(["a", "b"], [...list, { ...sponsor("d"), name: "Bay Print" }], "Bay Print")).toBe(true);
    expect(cameThrough(["a", "b", "c"], list, "Sponsor a")).toBe(false);
  });

  it("is looked for as the server writes it", () => {
    expect(cleanName("  Bay \n Print ")).toBe("Bay Print");
  });
});

describe("a logo on its way", () => {
  afterEach(() => vi.unstubAllGlobals());
  const cut = { uri: "file:///logo.webp", bytes: new Uint8Array([1, 2]), type: "image/webp" as const };
  const send = (answer: () => Promise<Response>) => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(answer);
    vi.stubGlobal("fetch", fetchMock);
    return { fetchMock, problem: sendPhoto({ kind: "sponsor", scope: "tournament", id: "t-1", name: "Ash & Sons", slots: ["corner"] }, cut) };
  };

  it("has its name and place with it", async () => {
    const { fetchMock, problem } = send(async () => Response.json({ url: "https://s/new", error: null }));
    expect(await problem).toBeNull();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/app/photo/sponsor?id=t-1&scope=tournament&name=Ash%20%26%20Sons&slots=corner");
    expect(init.body).toBe(cut.bytes);
  });

  it("is called a logo when it does not get there", async () => {
    expect(await send(async () => new Response("", { status: 502 })).problem).toBe("Could not save the logo. Try again.");
    expect(await send(async () => new Response("", { status: 401 })).problem).toBe("Sign in again to change the logo.");
  });
});
