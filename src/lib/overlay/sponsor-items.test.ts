import { describe, expect, it } from "vitest";
import type { Sponsor } from "~/lib/firebase/types";
import { applyOverlayPatch, overlayPatchOf } from "~/lib/overlay-state";
import { keptBy, ON_A_STREAM, sponsorsOnStream, streamSponsors } from "./sponsor-items";

describe("the sponsors of a match's stream", () => {
  const one = (id: string, slots: Sponsor["slots"] = ["corner"]): Sponsor => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots });
  const theirs = [one("a"), one("b", []), one("c")];
  const items = [{ id: "a", name: "Sponsor a", logoUrl: "https://s/a.webp" }, { id: "c", name: "Sponsor c", logoUrl: "https://s/c.webp" }];
  /** As they come back from the match. */
  const stored = (sponsors: typeof items) => {
    const patch = overlayPatchOf({ type: "SET_SPONSORS", sponsors }, 1_000)!;
    return applyOverlayPatch(null, patch, "x", 1_000).scene.sponsors!;
  };

  it("are how many, and it is said where they are seen", () => {
    expect(sponsorsOnStream(0)).toBe("There are no logos on the stream yet.");
    expect(sponsorsOnStream(1)).toBe("1 sponsor: in the corner of the picture, and on a card.");
    expect(sponsorsOnStream(2)).toBe("2 sponsors: they take turns in the corner of the picture, and all stand together on a card.");
  });

  it("need nothing where there are none, or once they are there", () => {
    expect(streamSponsors([], [])).toEqual({ note: sponsorsOnStream(0), put: null });
    expect(streamSponsors([], [one("b", [])]).put).toBeNull();
    expect(streamSponsors(stored(items), theirs)).toEqual({ note: sponsorsOnStream(2), put: null });
    expect(streamSponsors(stored(items.slice(0, 1)), theirs.slice(0, 1))).toEqual({ note: sponsorsOnStream(1), put: null });
  });

  it("are put there, those that show in the corner", () => {
    expect(streamSponsors([], theirs)).toEqual({ note: "Not on the stream yet.", put: items });
  });

  it("are brought up to date when the list has changed", () => {
    const { note, put } = streamSponsors(items, [theirs[2]!, theirs[0]!]);
    expect(note).toMatch(/still has those from before/);
    expect(put).toEqual([items[1], items[0]]);
    expect(streamSponsors(items, [])).toEqual({ note, put: [] });
    expect(streamSponsors(items, [{ ...theirs[0]!, name: "Bay Print" }, theirs[2]!]).put?.[0]?.name).toBe("Bay Print");
  });

  it("are left alone where they were typed in by hand and no logos are kept", () => {
    const typed = [{ id: "s1", name: "Corner Dairy" }];
    expect(streamSponsors(typed, [])).toEqual({ note: sponsorsOnStream(1), put: null });
    // Logos there are can take their place.
    expect(streamSponsors(typed, theirs).put).toEqual(items);
  });

  it("are no more than a stream takes", () => {
    const many = Array.from({ length: ON_A_STREAM + 2 }, (_, i) => one(`s${i}`));
    const put = streamSponsors([], many).put!;
    expect(put).toHaveLength(ON_A_STREAM);
    expect(stored(put as typeof items)).toHaveLength(ON_A_STREAM);
    expect(streamSponsors(stored(put as typeof items), many).put).toBeNull();
  });
});

it("a match's logos are kept by its tournament, else by its club", () => {
  const match = { tournament_id: "t1", club_id: "c1" };
  // The tournament has none: those of the club are on the stream.
  expect(keptBy(match, { source: "club", sourceId: "c1", sponsors: [] })).toEqual({ scope: "club", id: "c1" });
  expect(keptBy(match, { source: null, sourceId: null, sponsors: [] })).toEqual({ scope: "tournament", id: "t1" });
  expect(keptBy({ tournament_id: null, club_id: "c1" }, null)).toEqual({ scope: "club", id: "c1" });
  expect(keptBy({}, undefined)).toBeNull();
});
