import { beforeEach, describe, expect, it, vi } from "vitest";
import { drop, dropDone, keep, keepAll, keepFound, keepTrouble, keepYes, keptOf, noteRuns, notThese, offered, unsaid } from "../../../mobile/src/claims/kept";
import { claim, player } from "./made-up";

/** Each test is somebody else on the same phone. */
let uid = "";
let n = 0;
beforeEach(() => { uid = `me${++n}`; });

const mine = () => keptOf(uid).mine.map((c) => `${c.id} ${c.state}`);

describe("one's own, as the phone remembers them", () => {
  it("has the latest on top, and each once", () => {
    keep(uid, claim("asked"));
    keep(uid, claim("asked", { id: "c2", player: player({ id: "p2" }) }));
    keep(uid, claim("moving"));
    expect(mine()).toEqual(["c2 asked", "c1 moving"]);
  });

  it("belongs to whoever said it, and is there after the app was closed", () => {
    keep(uid, claim("asked"));
    expect(keptOf("somebody else").mine).toEqual([]);
    expect(localStorage.getItem("openscorer-this-is-me")).toContain(uid);
  });

  it("goes once it was read, or taken back", () => {
    keep(uid, claim("done"));
    keep(uid, claim("asked", { id: "c2" }));
    dropDone(uid);
    expect(mine()).toEqual(["c2 asked"]);
    drop(uid, "c2");
    expect(mine()).toEqual([]);
  });

  it("says why the rest was not moved until the server says otherwise", () => {
    keep(uid, claim("moving"));
    keepTrouble(uid, "c1", "Try again in a moment.");
    expect(keptOf(uid).mine[0]!.trouble).toBe("Try again in a moment.");
    keep(uid, claim("moving", { moved: 5 }));
    expect(keptOf(uid).mine[0]).not.toHaveProperty("trouble");
  });
});

describe("who runs a team without being in a squad", () => {
  it("is remembered for that person, beside what else is known of them", () => {
    keep(uid, claim("asked"));
    expect(keptOf(uid).runs).toBeFalsy();
    noteRuns(uid);
    expect(keptOf(uid).runs).toBe(true);
    expect(mine()).toEqual(["c1 asked"]);
    expect(keptOf("somebody else").runs).toBeFalsy();
  });

  // Noted while a match is being put together: that goes on.
  it("is known until the app is closed on a phone that is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("database or disk is full"); });
    expect(() => noteRuns(uid)).not.toThrow();
    expect(keptOf(uid).runs).toBe(true);
  });
});

describe("what the server says of all of them", () => {
  it("is news when one is over that was open here, and only then", () => {
    keep(uid, claim("asked"));
    expect(keepAll(uid, [claim("done"), claim("refused", { id: "old" })], ["c1"])).toBe(true);
    expect(mine()).toEqual(["c1 done"]);
    // Said once: the pages were read again then.
    expect(keepAll(uid, [claim("done")], ["c1"])).toBe(false);
  });

  it("changes nothing on the pages while nothing became theirs", () => {
    keep(uid, claim("asked"));
    expect(keepAll(uid, [claim("asked"), claim("done", { id: "old" })], ["c1"])).toBe(false);
    expect(keepAll(uid, [claim("refused")], ["c1"])).toBe(false);
  });

  it("brings what was said on the website", () => {
    keepAll(uid, [claim("asked")], []);
    expect(mine()).toEqual(["c1 asked"]);
  });

  it("does not take away one made after it was asked, nor an end nobody has read yet", () => {
    keep(uid, claim("done"));
    keep(uid, claim("asked", { id: "c2" }));
    keepAll(uid, [], ["c1"]);
    expect(mine()).toEqual(["c2 asked", "c1 done"]);
  });

  it("takes away what was taken back elsewhere", () => {
    keep(uid, claim("asked"));
    keepAll(uid, [], ["c1"]);
    expect(mine()).toEqual([]);
  });
});

describe("who one may be", () => {
  const [a, b] = [player({ id: "p1" }), player({ id: "p2", name: "nils h" })];

  it("is asked until one says yes or no", () => {
    keepFound(uid, [a, b], 1);
    keep(uid, claim("asked"));
    expect(offered(keptOf(uid)).map((p) => p.id)).toEqual(["p2"]);
    notThese(uid, [b]);
    expect(offered(keptOf(uid))).toEqual([]);
    // Looking for oneself on purpose, they are all there.
    expect(unsaid(keptOf(uid).found, keptOf(uid).mine).map((p) => p.id)).toEqual(["p2"]);
  });

  it("is asked again about somebody added since", () => {
    keepFound(uid, [a], 1);
    notThese(uid, [a]);
    keepFound(uid, [a, b], 2);
    expect(offered(keptOf(uid)).map((p) => p.id)).toEqual(["p2"]);
  });

  it("is nobody who has become them, or turned out to be somebody else", () => {
    keepFound(uid, [a, b], 1);
    keep(uid, claim("done"));
    dropDone(uid);
    expect(offered(keptOf(uid)).map((p) => p.id)).toEqual(["p2"]);
    keepAll(uid, [claim("refused", { id: "c2", player: b })], []);
    expect(offered(keptOf(uid))).toEqual([]);
  });

  it("offers one again whose claim was taken back", () => {
    keepFound(uid, [a], 1);
    keep(uid, claim("asked"));
    drop(uid, "c1");
    expect(offered(keptOf(uid)).map((p) => p.id)).toEqual(["p1"]);
  });
});

describe("a yes to somebody else", () => {
  it("is remembered only while there is something left to do", () => {
    keepYes(uid, "c1", "moving");
    keepYes(uid, "c2", "waits");
    keepYes(uid, "c3", "asked");
    keepYes(uid, "c4", "done");
    expect(keptOf(uid).others).toEqual([{ id: "c1", state: "moving" }, { id: "c2", state: "waits" }]);
    keepYes(uid, "c1", "done");
    keepYes(uid, "c2", null);
    expect(keptOf(uid).others).toEqual([]);
  });
});
