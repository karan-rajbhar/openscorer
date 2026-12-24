import { describe, expect, it } from "vitest";
import { surnameOf as bugStrip } from "~/components/overlay/packages/hundred-ball/balls";
import { shortName } from "~/components/overlay/packages/shared/derive";
import { surname as classic } from "~/components/overlay/packages/test-classic/logic";
import { bugName, surnameOf as worldFeed } from "~/components/overlay/packages/world-event/data";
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
    expect([bugStrip, worldFeed, bugName, classic].map((of) => of("Arjun 2"))).toEqual(Array(4).fill("Arjun 2"));
    expect([worldFeed("Arjun Dev Mehta"), bugName("Arjun Dev Mehta")]).toEqual(["Dev Mehta", "A Dev Mehta"]);
    expect(shortName("Venkatanarasimha Mehta 2", 12)).toBe("V. Mehta 2");
    expect([bugStrip, worldFeed, bugName, classic].map((of) => of(FORMER_PLAYER))).toEqual(Array(4).fill(FORMER_PLAYER));
  });
});
