import { describe, expect, it, vi } from "vitest";
import type { Answer, PlayerLink } from "~/lib/claims/types";
import { forgetLink, linkFor } from "../../../mobile/src/claims/link";

const MINUTE = 60_000;
let n = 0;
const make = () => vi.fn(async (): Promise<Answer<PlayerLink>> => ({ data: { url: `https://openscorer.in/join/${++n}`, text: "Open this", until: "2027-01-22" }, error: null }));

describe("a player's own link", () => {
  // A new one takes the place of the last: the one just sent would be dead.
  it("stays the same for who sends it a second time", async () => {
    const maker = make();
    const first = await linkFor("me", "p1", maker, 0);
    expect(await linkFor("me", "p1", maker, 9 * MINUTE)).toEqual(first);
    expect(maker).toHaveBeenCalledTimes(1);
    expect(await linkFor("me", "p1", maker, 10 * MINUTE)).not.toEqual(first);
  });

  it("is for that player, and from whoever sends it", async () => {
    const maker = make();
    const links = await Promise.all([["a", "p1"], ["a", "p2"], ["b", "p1"]].map(([uid, player]) => linkFor(uid!, player!, maker, 0)));
    expect(new Set(links.map((l) => l.data!.url)).size).toBe(3);
  });

  it("is asked for again when it was not made", async () => {
    const maker = make().mockResolvedValueOnce({ data: null, error: "Not today" });
    expect((await linkFor("me", "p3", maker, 0)).error).toBe("Not today");
    expect((await linkFor("me", "p3", maker, 1)).data).not.toBeNull();
  });

  // The server asks once more only by a link made since: the one from before stays refused.
  it("is a new one after a no about that player, and only of that player", async () => {
    const maker = make();
    const [first, other] = [await linkFor("me", "p4", maker, 0), await linkFor("me", "p5", maker, 0)];
    forgetLink("me", "p4");
    expect(await linkFor("me", "p4", maker, 1)).not.toEqual(first);
    expect(await linkFor("me", "p5", maker, 1)).toEqual(other);
  });
});
