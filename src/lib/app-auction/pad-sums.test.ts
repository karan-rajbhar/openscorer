import { describe, expect, it } from "vitest";
import { GAP, padSizes, roomForTeams } from "../../../mobile/src/auction/pad-sums";

/** What is left of a phone's height under the app's bar and above the phone's own. */
const PHONES = {
  "320 x 568": 464,
  "320 x 640": 536,
  "360 x 640": 512,
  "iPhone SE": 593,
  "360 x 780": 670,
  "360 x 800": 690,
  "411 x 914": 804,
};
type Phone = keyof typeof PHONES;

/** How many rows of keys are in sight at once, of how many. */
function rows(phone: Phone, teams: number, text = 1): [seen: number, of: number] {
  const height = PHONES[phone];
  const sizes = padSizes({ height, text, teams });
  const of = Math.ceil(teams / 2);
  return [Math.min(of, Math.floor((roomForTeams(height, sizes) + GAP) / (sizes.low + GAP))), of];
}
const allSeen = (phone: Phone, teams: number, text?: number) => {
  const [seen, of] = rows(phone, teams, text);
  return seen === of;
};

describe("the room on the auctioneer's page", () => {
  it("has every team in sight on the phones people have", () => {
    for (const phone of ["iPhone SE", "360 x 780", "360 x 800", "411 x 914"] as const) {
      for (const teams of [2, 4, 8, 10]) expect(`${phone} ${teams} ${allSeen(phone, teams)}`).toBe(`${phone} ${teams} true`);
    }
    expect(allSeen("360 x 800", 10, 1.4)).toBe(true);
    expect(allSeen("320 x 640", 8)).toBe(true);
    expect(allSeen("320 x 568", 4)).toBe(true);
  });

  it("never has less than four teams in sight, on the smallest phone with the largest text", () => {
    for (const phone of Object.keys(PHONES) as Phone[]) {
      for (const text of [1, 1.2, 1.4]) expect(rows(phone, 10, text)[0]).toBeGreaterThanOrEqual(2);
    }
  });

  it("shows the player's figures where that hides no key", () => {
    const full = (phone: Phone, teams: number, text = 1) => padSizes({ height: PHONES[phone], text, teams }).full;
    expect([full("360 x 800", 10), full("360 x 640", 4), full("411 x 914", 10)]).toEqual([true, true, true]);
    expect([full("360 x 640", 8), full("360 x 800", 10, 1.4), full("320 x 568", 4)]).toEqual([false, false, false]);
    for (const phone of Object.keys(PHONES) as Phone[]) {
      for (const teams of [4, 8, 10]) if (full(phone, teams)) expect(allSeen(phone, teams)).toBe(true);
    }
  });

  it("gives what is over to the keys first, then to the price", () => {
    const sizes = (phone: Phone, teams: number) => padSizes({ height: PHONES[phone], text: 1, teams });
    // The least two lines of a name and what is left need, and the most.
    expect(sizes("360 x 800", 10)).toMatchObject({ low: 52, high: 72, price: 40 });
    expect(sizes("411 x 914", 4).price).toBe(72);
    // With few teams there is more over than the price takes.
    expect(sizes("411 x 914", 4)).toMatchObject({ high: 108, large: true });
    expect(sizes("360 x 800", 4).large).toBe(true);
    expect(sizes("411 x 914", 8)).toMatchObject({ high: 81, large: false });
    expect(sizes("360 x 640", 4)).toMatchObject({ high: 72, large: false });
    // However it is shared out, all of it stays on the page.
    for (const phone of Object.keys(PHONES) as Phone[]) {
      for (const teams of [2, 4, 8, 10]) {
        const at = sizes(phone, teams);
        if (at.price > 40) expect(roomForTeams(PHONES[phone], at)).toBeGreaterThanOrEqual(at.teams);
        // Larger letters only in a key that holds a name of two lines in them.
        if (at.large) expect(at.high).toBeGreaterThanOrEqual(2 * 24 + 21 + 8);
      }
    }
  });
});
