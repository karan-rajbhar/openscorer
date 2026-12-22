// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CARD_FOOT,
  CARD_HEAD,
  CARD_W,
  FOOTER_H,
  GAP,
  HEADER_H,
  MAX_PIXELS,
  PAD,
  ROW_MAX,
  ROW_MIN,
  fitText,
  planSquadsImage,
  squadsImageModel,
  wrapLink,
  type SquadsLayout,
} from "./squads-share-layout";

const teamsOf = (teams: number, players: number) =>
  Array<number>(teams).fill(players);

/** Cards a row, top to bottom. */
function shape(layout: SquadsLayout): number[] {
  const rows = new Map<number, number>();
  for (const card of layout.cards) {
    rows.set(card.y, (rows.get(card.y) ?? 0) + 1);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
}

/** Everything a sound layout holds, whatever the teams. */
function expectSound(layout: SquadsLayout, counts: readonly number[]) {
  // A phone can draw it, and a chat app does not have to shrink it much.
  expect(layout.width * layout.height).toBeLessThanOrEqual(MAX_PIXELS);
  expect(layout.width).toBe(Math.floor(layout.W * layout.scale));
  expect(layout.height).toBe(Math.floor(layout.H * layout.scale));
  expect(layout.scale).toBeLessThanOrEqual(2);
  expect(layout.rowH).toBeGreaterThanOrEqual(ROW_MIN);
  expect(layout.rowH).toBeLessThanOrEqual(ROW_MAX);

  expect(layout.cards.map((c) => c.team)).toEqual(counts.map((_, i) => i));
  layout.cards.forEach((card, i) => {
    // Inside the picture, between the header and the footer.
    expect(card.x).toBeGreaterThanOrEqual(PAD);
    expect(card.x + card.w).toBeLessThanOrEqual(layout.W - PAD);
    expect(card.y).toBeGreaterThanOrEqual(HEADER_H);
    expect(card.y + card.h).toBeLessThanOrEqual(layout.H - FOOTER_H);
    // Every player is drawn or counted, and the rows fit the card.
    expect(card.shown + card.more).toBe(counts[i]);
    const rows = Math.max(1, card.shown + (card.more > 0 ? 1 : 0));
    expect(CARD_HEAD + rows * layout.rowH + CARD_FOOT).toBeLessThanOrEqual(
      card.h,
    );
    // No card overlaps another.
    for (const other of layout.cards.slice(i + 1)) {
      const apart =
        other.x >= card.x + card.w + GAP ||
        card.x >= other.x + other.w + GAP ||
        other.y >= card.y + card.h + GAP ||
        card.y >= other.y + other.h + GAP;
      expect(apart).toBe(true);
    }
  });
}

describe("planSquadsImage", () => {
  it("stacks two teams, one over the other", () => {
    const counts = teamsOf(2, 16);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([1, 1]);
    expect(layout.W).toBe(2 * PAD + CARD_W);
    // Room to spare: full rows, drawn at twice the size for a sharp picture.
    expect(layout.rowH).toBe(ROW_MAX);
    expect(layout.scale).toBe(2);
    expect(layout.cards.every((c) => c.more === 0)).toBe(true);
  });

  it("puts four teams two by two", () => {
    const counts = teamsOf(4, 16);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([2, 2]);
    expect(layout.rowH).toBe(ROW_MAX);
    expect(layout.cards.every((c) => c.more === 0)).toBe(true);
  });

  it("puts eight teams three a row, the last two in the middle", () => {
    const counts = teamsOf(8, 16);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([3, 3, 2]);
    const last = layout.cards.slice(-2);
    // The same space on both sides of the short row.
    expect(last[0]!.x - PAD).toBeCloseTo(
      layout.W - PAD - (last[1]!.x + last[1]!.w),
    );
    expect(layout.cards.every((c) => c.more === 0)).toBe(true);
  });

  it("fits twelve teams of sixteen, three by four, every player named", () => {
    const counts = teamsOf(12, 16);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([3, 3, 3, 3]);
    expect(layout.rowH).toBe(ROW_MAX);
    expect(layout.cards.every((c) => c.shown === 16 && c.more === 0)).toBe(
      true,
    );
    // Taller than wide: it is read on a phone.
    expect(layout.height).toBeGreaterThan(layout.width);
  });

  it("names every player of up to twelve teams of sixteen", () => {
    for (let teams = 1; teams <= 12; teams++) {
      for (const players of [0, 1, 11, 16]) {
        const counts = teamsOf(teams, players);
        const layout = planSquadsImage(counts);
        expectSound(layout, counts);
        expect(layout.cards.every((c) => c.more === 0)).toBe(true);
      }
    }
  });

  it("is sound for more teams than that", () => {
    for (let teams = 13; teams <= 20; teams++) {
      const counts = teamsOf(teams, 16);
      expectSound(planSquadsImage(counts), counts);
    }
  });

  it("makes each row of cards as tall as its longest squad", () => {
    const counts = [16, 11, 12, 3];
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([2, 2]);
    const [a, b, c, d] = layout.cards;
    expect(a!.h).toBe(b!.h);
    expect(c!.h).toBe(d!.h);
    expect(a!.h - c!.h).toBe(4 * layout.rowH);
  });

  it("shrinks the rows before it leaves anyone out", () => {
    const counts = teamsOf(12, 20);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(layout.rowH).toBeLessThan(ROW_MAX);
    expect(layout.font).toBeLessThan(planSquadsImage(teamsOf(12, 16)).font);
    expect(layout.cards.every((c) => c.shown === 20 && c.more === 0)).toBe(
      true,
    );
  });

  it("then names as many as fit and counts the rest", () => {
    const counts = teamsOf(12, 30);
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    expect(shape(layout)).toEqual([3, 3, 3, 3]);
    expect(layout.rowH).toBe(ROW_MIN);
    for (const card of layout.cards) {
      expect(card.more).toBeGreaterThan(0);
      expect(card.shown).toBeGreaterThanOrEqual(16);
      expect(card.shown + card.more).toBe(30);
    }
    // One more name a card would not fit the limit.
    const rows = layout.cards[0]!.shown + 2;
    const taller =
      HEADER_H +
      FOOTER_H +
      3 * GAP +
      4 * (CARD_HEAD + rows * ROW_MIN + CARD_FOOT);
    expect(layout.W * taller).toBeGreaterThan(MAX_PIXELS);
  });

  it("cuts only the squads that are too long", () => {
    const counts = [...teamsOf(9, 40), ...teamsOf(3, 12)];
    const layout = planSquadsImage(counts);
    expectSound(layout, counts);
    for (const card of layout.cards.slice(0, 9)) {
      expect(card.more).toBeGreaterThan(0);
    }
    for (const card of layout.cards.slice(9)) {
      expect(card).toMatchObject({ shown: 12, more: 0 });
    }
  });

  it("stays under the pixel limit however many teams there are", () => {
    for (const [teams, players] of [
      [24, 25],
      [60, 40],
      [200, 40],
    ] as const) {
      const layout = planSquadsImage(teamsOf(teams, players));
      expect(layout.width * layout.height).toBeLessThanOrEqual(MAX_PIXELS);
      expect(layout.cards).toHaveLength(teams);
      for (const card of layout.cards) {
        expect(card.shown + card.more).toBe(players);
      }
    }
  });

  it("draws the header and the link alone when there is no team", () => {
    const layout = planSquadsImage([]);
    expect(layout.cards).toEqual([]);
    expect(layout.H).toBe(HEADER_H + FOOTER_H);
    expect(layout.width * layout.height).toBeLessThanOrEqual(MAX_PIXELS);
  });
});

describe("fitText", () => {
  // Eight units a character, like the canvas tests' context.
  const measure = (text: string) => text.length * 8;

  it("leaves a name that fits alone", () => {
    expect(fitText("Asha Rao", 100, measure)).toBe("Asha Rao");
  });

  it("shortens a long name to the width, by its measure", () => {
    const short = fitText("Venkataraghavan Srinivasaraghavan", 120, measure);
    expect(short.endsWith("…")).toBe(true);
    expect(measure(short)).toBeLessThanOrEqual(120);
    expect(
      "Venkataraghavan Srinivasaraghavan".startsWith(short.slice(0, -1)),
    ).toBe(true);
  });

  it("does not leave a space before the ellipsis", () => {
    expect(fitText("Asha Rao Kulkarni", 48, measure)).toBe("Asha…");
  });
});

describe("wrapLink", () => {
  const measure = (text: string) => text.length * 8;
  const link = "https://openscorer.example/tournaments/t1/auction";

  it("keeps a link that fits on one line", () => {
    expect(wrapLink(link, 400, measure)).toEqual([link]);
  });

  it("breaks between two parts of the link when the rest then fits", () => {
    expect(wrapLink(link, 336, measure)).toEqual([
      "https://openscorer.example/tournaments/t1/",
      "auction",
    ]);
  });

  it("else breaks where the line ends, and loses nothing", () => {
    // The last slash that fits is too early for the rest to fit a line.
    const long =
      "https://openscorer.example/tournaments/3fa85f64-5717-4562-b3fc-2c963f66afa6/auction";
    const lines = wrapLink(long, 360, measure);
    expect(lines).toHaveLength(2);
    expect(lines.join("")).toBe(long);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(360);
  });

  it("shortens the second line when even two are not enough", () => {
    const lines = wrapLink(link, 120, measure);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith("…")).toBe(true);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(120);
  });
});

describe("squadsImageModel", () => {
  it("takes each team's players, prices and spending from the summary", () => {
    const model = squadsImageModel(
      "Winter Cup",
      { unit: "money", currency: "₹" },
      {
        teams: [
          {
            team: {
              id: "a",
              name: "Royal Lions",
              short_name: null,
              logo_url: null,
              primary_color: null,
              owners: [],
            },
            players: [
              {
                id: "p1",
                name: "Zoya",
                price: 1_200,
                kind: "bid",
                category_id: null,
                player: null,
              },
            ],
            standing: {
              spent: 1_450,
              left: 8_550,
              count: 1,
              slots: 4,
              needed: 1,
              reserve: 0,
              max_bid: 8_550,
            },
          },
        ],
      },
    );
    expect(model).toEqual({
      name: "Winter Cup",
      style: { unit: "money", currency: "₹" },
      teams: [
        {
          name: "Royal Lions",
          short: "ROY",
          players: [{ name: "Zoya", price: 1_200 }],
          spent: 1_450,
        },
      ],
    });
  });
});
