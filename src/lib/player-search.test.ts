import { describe, expect, it } from "vitest";
import {
  foundPlayerHint,
  playerMatches,
  sameNamePlayer,
  teammatesOf,
  typedHandle,
  typedPlayer,
  whyNotAddable,
} from "./player-search";

describe("existing player suggestions", () => {
  it("says who someone is in a few words", () => {
    expect(foundPlayerHint({ id: "a", name: "A", teams: ["Lions"] })).toBe(
      "Plays for Lions",
    );
    expect(
      foundPlayerHint({ id: "a", name: "A", teams: ["Lions", "Tigers"] }),
    ).toBe("Plays for Lions, Tigers");
    // A regular of sides made each day: a count, not a list of names.
    expect(
      foundPlayerHint({
        id: "a",
        name: "A",
        teams: ["27 Oct A", "26 Oct B", "25 Oct A"],
      }),
    ).toBe("In 3 of your teams");
    expect(foundPlayerHint({ id: "a", name: "A", matches: 42 })).toBe(
      "42 matches",
    );
    expect(foundPlayerHint({ id: "a", name: "A", matches: 1 })).toBe("1 match");
    expect(
      foundPlayerHint({ id: "a", name: "A", username: "rahul", matches: 0 }),
    ).toBe("@rahul · No matches yet");
    // Not counted is not none: someone kept on the device may have played 40.
    expect(foundPlayerHint({ id: "a", name: "A", username: "rahul" })).toBe(
      "@rahul",
    );
    expect(foundPlayerHint({ id: "a", name: "A" })).toBe("On OpenScorer");
    // Without an account: the team they are from, not the handle made up for them.
    expect(
      foundPlayerHint({ id: "a", name: "A", username: "a_1", from: "Sunday Eleven", matches: 14 }),
    ).toBe("Sunday Eleven · 14 matches");
  });

  it("matches like the server: word starts in any order, or part of a name", () => {
    const rahul = { name: "Rahul Sharma", username: "rahul_s" };
    expect(playerMatches("rah", rahul)).toBe(true);
    expect(playerMatches("rah sh", rahul)).toBe(true);
    expect(playerMatches("sharma rahul", rahul)).toBe(true);
    expect(playerMatches("sharma", rahul)).toBe(true);
    expect(playerMatches("hul", rahul)).toBe(true);
    expect(playerMatches("rahul k", rahul)).toBe(false);
    expect(playerMatches("rahul sharma", { name: "Rahul Kumar Sharma" })).toBe(
      true,
    );
    expect(playerMatches("jose", { name: "José Patel" })).toBe(true);
    // Names outside the search keys' alphabet still match as typed.
    expect(playerMatches("राहुल", { name: "राहुल शर्मा" })).toBe(true);
  });

  it('"@" looks at usernames only', () => {
    const rahul = { name: "Rahul Sharma", username: "r_sharma" };
    expect(playerMatches("@r_shar", rahul)).toBe(true);
    expect(playerMatches("@R_SHAR", rahul)).toBe(true);
    expect(playerMatches("@rahul", rahul)).toBe(false);
    expect(playerMatches("@rahul", { name: "Rahul Sharma" })).toBe(false);
    expect(playerMatches("r_shar", rahul)).toBe(true);
  });

  it("says who is a member of the club being added to", () => {
    expect(
      foundPlayerHint({ id: "a", name: "A", clubMember: true, matches: 3 }),
    ).toBe("Club member · 3 matches");
  });

  it("finds someone of exactly the name being added", () => {
    const rahul = { id: "r", name: "Rahul Sharma" };
    expect(sameNamePlayer("  rahul   SHARMA ", [rahul])).toBe(rahul);
    expect(sameNamePlayer("Rahul", [rahul])).toBeNull();
    expect(sameNamePlayer("", [rahul])).toBeNull();
  });

  it("takes a phone number for no part of a name, and leaves a username as it is", () => {
    expect(
      [" Asha   Rao ", "Asha Rao +91 98765 43210", "98765 43210", "@asha9876543210", ""].map(typedPlayer),
    ).toEqual(["Asha Rao", "Asha Rao", "98765 43210", "@asha9876543210", ""]);
  });

  it("reads a typed username", () => {
    expect(typedHandle("  @Rahul_S ")).toBe("rahul_s");
    expect(typedHandle("@")).toBe("");
    expect(typedHandle("Rahul")).toBeNull();
  });

  it("refuses only who cannot play for the team today", () => {
    const p = { id: "a", name: "A" };
    expect(whyNotAddable(p, "Lions")).toBeNull();
    // A squad is a standing roster: the other side's is no reason.
    expect(whyNotAddable({ ...p, teams: ["Tigers"] }, "Lions")).toBeNull();
    expect(
      whyNotAddable({ ...p, teams: ["Tigers"], playedFor: "Tigers" }, "Lions"),
    ).toBe("Played for Tigers");
    expect(whyNotAddable({ ...p, teams: ["Lions"] }, "Lions")).toBe(
      "Already in Lions",
    );
    expect(
      whyNotAddable({ ...p, unavailable: "Already in this match" }, "Lions"),
    ).toBe("Already in this match");
  });

  it("lists each teammate once with every team they are in", () => {
    expect(
      teammatesOf([
        { name: "Lions", players: [{ id: "p1", name: "Rahul" }] },
        {
          name: "Tigers",
          players: [
            { id: "p1", name: "Rahul" },
            { id: "p2", name: "Arjun" },
          ],
        },
        { name: "Hawks" },
      ]),
    ).toEqual([
      { id: "p1", name: "Rahul", teams: ["Lions", "Tigers"] },
      { id: "p2", name: "Arjun", teams: ["Tigers"] },
    ]);
  });
});

describe("names that sound the same", () => {
  it("folds honorifics, spellings and doubled letters", async () => {
    const { nameSoundKey } = await import("./player-search");
    expect(nameSoundKey("Naveen sir")).toBe("navin");
    expect(nameSoundKey("Navin Sir")).toBe("navin");
    expect(nameSoundKey("Vinayak")).toBe("vinayak");
    expect(nameSoundKey("Shubham Bhai")).toBe("subham");
    expect(nameSoundKey("Pooja")).toBe(nameSoundKey("Puja"));
    expect(nameSoundKey("Ashwin")).toBe(nameSoundKey("Asvin"));
  });

  it("finds an exact name, a spelling variant, and a first name only on the screen", async () => {
    const { similarNamePlayer } = await import("./player-search");
    const found = [{ id: "1", name: "Naveen sir" }];
    expect(similarNamePlayer("Navin Sir", found)?.id).toBe("1");
    expect(similarNamePlayer("Naveen sir", found)?.id).toBe("1");
    expect(similarNamePlayer("Vinayak", found)).toBeNull();
    // The squad's own before a stranger of that name.
    expect(
      similarNamePlayer("Navin", found, [{ id: "mine", name: "Naveen Sir" }])?.id,
    ).toBe("mine");
    // A first name: only among the people on the screen.
    const amit = [{ id: "aj", name: "Amit Jaiswal" }];
    expect(similarNamePlayer("Amit", amit)).toBeNull();
    expect(similarNamePlayer("Amit", [], amit)?.id).toBe("aj");
    expect(similarNamePlayer("Amit Kumar", [], [{ id: "a", name: "Amit" }])?.id).toBe("a");
    // Too short to say anything.
    expect(similarNamePlayer("Al", [], [{ id: "x", name: "Al" }])?.id).toBe("x");
    expect(similarNamePlayer("Jo", [], [{ id: "x", name: "Joe" }])).toBeNull();
  });
});

describe("a name being typed, spelt another way", () => {
  it("finds them from the third letter, and nobody else", async () => {
    const { mayBeSpeltAs } = await import("./player-search");
    for (const typed of ["Navin", "navi", "Navin Sir", "NAVEE"]) {
      expect(mayBeSpeltAs(typed, "Naveen Sir")).toBe(true);
    }
    expect(mayBeSpeltAs("Imraan", "Imran")).toBe(true);
    expect(mayBeSpeltAs("Navin Patil", "Naveen Patil")).toBe(true);
    expect(mayBeSpeltAs("Navin Patil", "Naveen Sir")).toBe(false);
    expect(mayBeSpeltAs("Sa", "Naveen Sir")).toBe(false);
    expect(mayBeSpeltAs("Rohit", "Mohit")).toBe(false);
    // An honorific alone names nobody, and a handle is not a name.
    expect(mayBeSpeltAs("sir", "Naveen Sir")).toBe(false);
    expect(mayBeSpeltAs("@navin", "Naveen Sir")).toBe(false);
    expect(mayBeSpeltAs("", "Naveen Sir")).toBe(false);
  });
});

describe("possibleDuplicates", () => {
  const squad = [
    { id: "a", name: "Sanket" },
    { id: "b", name: "Sa" },
    { id: "c", name: "Naveen sir" },
    { id: "d", name: "Navin Sir" },
    { id: "e", name: "Raj" },
    { id: "f", name: "Rajesh Kumar" },
  ];
  const placeholders = new Set(["b", "d", "e", "f"]);

  it("pairs a placeholder with the player it may be, keeping the account", async () => {
    const { possibleDuplicates } = await import("./player-search");
    const pairs = possibleDuplicates(squad, (id) => placeholders.has(id));
    expect(pairs.map((p) => [p.duplicate.name, p.keeper.name])).toEqual([
      ["Sa", "Sanket"],
      ["Navin Sir", "Naveen sir"],
      ["Raj", "Rajesh Kumar"],
    ]);
  });

  it("never offers an account as the duplicate", async () => {
    const { possibleDuplicates } = await import("./player-search");
    expect(possibleDuplicates(squad, () => false)).toEqual([]);
  });
});
