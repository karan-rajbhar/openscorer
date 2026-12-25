import { describe, expect, it } from "vitest";
import { shortName } from "~/components/overlay/packages/shared/derive";
import { nameForms } from "~/components/overlay/packages/shared/fit";
import { FORMER_PLAYER } from "./former-player";
import { initialAndSurname, surnameOf } from "./surname";

describe("a player's name where there is little room", () => {
  it.each([
    ["Arjun Mehta", "Mehta", "A Mehta"],
    ["Arjun Dev Mehta", "Mehta", "A Mehta"],
    ["Arjun", "Arjun", "Arjun"],
    // Two of a name in one club: they were "2" and "K" on the summary.
    ["Arjun 2", "Arjun 2", "Arjun 2"],
    ["Arjun K", "Arjun K", "Arjun K"],
    ["Arjun Mehta 2", "Mehta 2", "A Mehta 2"],
    ["राम 2", "राम 2", "राम 2"],
    ["7", "7", "7"],
    ["", "", ""],
    // Who deleted their account: "F player" and "player" were on the scorecards and the stream.
    [FORMER_PLAYER, FORMER_PLAYER, FORMER_PLAYER],
  ])("%s", (name, short, withInitial) => {
    expect(surnameOf(name)).toBe(short);
    expect(initialAndSurname(name)).toBe(withInitial);
  });

  it("is a name on the stream too", () => {
    // There is nothing shorter to call them.
    for (const name of ["Arjun 2", FORMER_PLAYER]) expect(nameForms(name)).toEqual([name]);
    expect(nameForms("Arjun Mehta 2")).toEqual(["Arjun Mehta 2", "A. Mehta 2", "Mehta 2"]);
    expect(shortName("Venkatanarasimha Mehta 2", 12)).toBe("V. Mehta 2");
  });
});
