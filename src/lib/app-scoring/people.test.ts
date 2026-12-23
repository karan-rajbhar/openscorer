import { describe, expect, it } from "vitest";
import { scorerRows, typedIs } from "../../../mobile/src/scoring/people";

const person = (id: string, username?: string) => ({ id, full_name: id.toUpperCase(), avatar_url: null, username });

describe("what was typed to find a scorer", () => {
  it("tells a name from an address, and a whole one from the start of it", () => {
    expect(["", " a ", "as", "asha stone"].map(typedIs)).toEqual(["nothing", "nothing", "a name", "a name"]);
    expect(["asha@", "asha@example", "asha@example.c", "@asha"].map(typedIs)).toEqual(Array(4).fill("part of an email"));
    expect(typedIs(" asha@example.com ")).toBe("an email");
  });
});

describe("who scores a match", () => {
  const who = { createdBy: person("asha"), matchAdmins: [person("ravi", "ravi1"), person("asha"), person("noor")] };

  it("puts whoever started it first, once, and lets only them take others off", () => {
    expect(scorerRows(who, "asha").map((r) => [r.id, r.note, r.removable])).toEqual([
      ["asha", "You started the match", false],
      ["ravi", "@ravi1", true],
      ["noor", null, true],
    ]);
    expect(scorerRows(who, "noor").map((r) => [r.id, r.note, r.removable])).toEqual([
      ["asha", "Started the match", false],
      ["ravi", "@ravi1", false],
      ["noor", "You", false],
    ]);
  });

  it("does without whoever started it", () => {
    expect(scorerRows({ createdBy: null, matchAdmins: [person("ravi")] }, null)).toMatchObject([{ id: "ravi", removable: false }]);
  });
});
