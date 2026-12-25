import { describe, expect, it } from "vitest";
import type { MyPlayer } from "~/lib/my-players";
import type { FoundPlayer } from "~/lib/player-search";
import { lineSaid, pastedOf, toLookUp } from "./pasted";

// Whom else a name may mean, and what is said of a list, is tested with the
// app's words in `~/lib/app-auction/players-words.test.ts`.

const TOVE: MyPlayer = {
  id: "tove",
  name: "Tove Quist",
  username: null,
  teams: 2,
  latest: ["Elm Row W5", "Fir Lane W4"],
};
const found = (
  id: string,
  name = "Tove Quist",
  over: Partial<FoundPlayer> = {},
): FoundPlayer => ({ id, name, ...over });

/** What becomes of one name, by the people you play with and whoever the server finds. */
const line = (
  name: string,
  {
    mine = [TOVE],
    server = [],
    here = [],
  }: { mine?: MyPlayer[]; server?: FoundPlayer[]; here?: FoundPlayer[] } = {},
) => pastedOf([name], here, () => server, mine)[0]!;
const as = (...of: Parameters<typeof line>) => {
  const is = line(...of).as;
  return typeof is === "string" ? is : is.id;
};

describe("a list that names the people you play with", () => {
  it("means the one of them with that very name, however many others have it", () => {
    const others = ["a", "b", "c"].map((id) =>
      found(id, "Tove Quist", { username: `tove_${id}`, matches: 1 }),
    );
    expect(as("tove quist", { server: others })).toBe("tove");
    expect(lineSaid(line("Tove Quist", { server: others }))).toBe(
      "Plays for Elm Row W5, Fir Lane W4",
    );
    const regular = { ...TOVE, teams: 12 };
    expect(lineSaid(line("Tove Quist", { mine: [regular] }))).toBe(
      "In 12 of your teams",
    );
    // Not loaded yet: as before.
    expect(as("Tove Quist", { mine: [], server: others })).toBe("ask");
  });

  it("asks where two of them have the name, or where only the first name or the sound of it fits", () => {
    expect(as("Tove Quist", { mine: [TOVE, { ...TOVE, id: "tove2" }] })).toBe("ask");
    expect(line("Tove")).toMatchObject({ as: "ask", like: [{ id: "tove" }] });
    expect(line("Tove Quisst")).toMatchObject({ as: "ask", like: [{ id: "tove" }] });
    expect(as("Tove Berg")).toBe("new");
    // As two alike in one list always do.
    const [, second] = pastedOf(["Tove Quisst", "Tove Quist"], [], () => [], [TOVE]);
    expect(second!.as).toBe("ask");
  });

  it("asks about them first, then the club's members, then the others, each of them once", () => {
    const { like } = line("Tove Quist", {
      mine: [TOVE, { ...TOVE, id: "tove2", teams: 1, latest: ["Oak End W3"] }],
      server: [
        found("member", "Tove Quist", { clubMember: true }),
        found("tove", "Tove Quist", { photo: "tove.jpg", matches: 9 }),
        found("other"),
      ],
    });
    expect(like.map((p) => p.id)).toEqual(["tove", "tove2", "member", "other"]);
    // With the photo of whoever was looked up.
    expect(like[0]!.photo).toBe("tove.jpg");
  });

  it("asks where one of them and a member of the club have the name, not where they are one", () => {
    const member = (id: string) => [found(id, "Tove Quist", { clubMember: true })];
    expect(as("Tove Quist", { server: member("other") })).toBe("ask");
    expect(as("Tove Quist", { server: member("tove") })).toBe("tove");
  });

  it("offers whoever is in the team already as that alone", () => {
    const here = [found("tove")];
    expect(line("Tove", { here }).like).toEqual(here);
    expect(line("Tove Quist", { here }).as).toBe(here[0]);
  });
});

describe("the names only the server knows", () => {
  const names = ["Asha Rao", "Tove Quist", "Tove", "Dev Patel"];
  const here = [found("asha", "Asha Rao")];

  it("are none that is in the team, or that one you play with has", () => {
    expect(toLookUp(names, here, [TOVE], null)).toEqual(["Tove", "Dev Patel"]);
    expect(toLookUp(names, here, [TOVE, { ...TOVE, id: "tove2" }], null)).toEqual([
      "Tove Quist",
      "Tove",
      "Dev Patel",
    ]);
  });

  it("are all of them for a club: one of its members may have the same name", () => {
    expect(toLookUp(names, here, [TOVE], "c1")).toEqual(names);
  });
});
