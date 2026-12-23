import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PIXELS,
  planSquadsImage,
  type SquadsImageModel,
} from "./squads-share-layout";

const canvasMock = vi.hoisted(() => ({
  made: [] as Array<{ width: number; height: number }>,
  ctx: null as unknown,
  qr: null as unknown,
}));

vi.mock("~/lib/canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/canvas")>()),
  // jsdom has no canvas: the layout and the drawing calls are what count.
  createCanvas: (width: number, height: number) => {
    canvasMock.made.push({ width, height });
    return {
      canvas: {
        width,
        height,
        toBlob: (done: (blob: Blob) => void) =>
          done(new Blob(["png"], { type: "image/png" })),
      },
      ctx: canvasMock.ctx,
    };
  },
  generateQRImage: async () => canvasMock.qr,
}));

import { auctionSquadsImageFile, drawSquads } from "./squads-share-image";

const URL_ = "https://openscorer.example/tournaments/t1/auction";

/** A context that records what is written and where. */
function fakeContext() {
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const calls: string[] = [];
  let font = "";
  let align = "left";
  const ctx = {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    fillText: vi.fn((text: string, x: number, y: number) => {
      // Where the text starts, whichever side it is aligned to.
      const start = align === "right" ? x - text.length * 8 : x;
      texts.push({ text: String(text), x: start, y });
      calls.push("fillText");
    }),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    roundRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn((x: number) => calls.push(`scale ${x}`)),
    // Eight units a character, whatever the face.
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    set fillStyle(_: unknown) {},
    set strokeStyle(_: unknown) {},
    set lineWidth(_: unknown) {},
    set font(value: string) {
      font = value;
    },
    get font() {
      return font;
    },
    set textAlign(value: string) {
      align = value;
    },
    set textBaseline(_: unknown) {},
    set shadowColor(_: unknown) {},
    set shadowBlur(_: unknown) {},
    set shadowOffsetY(_: unknown) {},
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    texts,
    calls,
    drawImage: ctx.drawImage,
    written: () => texts.map((t) => t.text),
  };
}

function modelOf(
  teams: number,
  players: number,
  style: SquadsImageModel["style"] = { unit: "points", currency: "₹" },
): SquadsImageModel {
  return {
    name: "Winter Cup",
    style,
    teams: Array.from({ length: teams }, (_, t) => ({
      name: `Team ${t + 1}`,
      short: `T${t + 1}`,
      players: Array.from({ length: players }, (_, i) => ({
        name: `Player ${t + 1}.${i + 1}`,
        price: 1_000 + (players - i) * 100,
      })),
      spent: 25_000 + t,
    })),
  };
}

const draw = (model: SquadsImageModel, qr: HTMLImageElement | null = null) => {
  const fake = fakeContext();
  const layout = planSquadsImage(model.teams.map((t) => t.players.length));
  drawSquads(fake.ctx, model, layout, URL_, qr);
  return { ...fake, layout };
};

describe("drawSquads", () => {
  it("names the tournament, what the picture is and how much it holds", () => {
    const { written } = draw(modelOf(4, 3));
    expect(written()).toContain("OpenScorer");
    expect(written()).toContain("Winter Cup");
    expect(written()).toContain("Auction squads");
    expect(written()).toContain("4 teams · 12 players");
  });

  it("draws every team with each player, their price and the team's total", () => {
    const model = modelOf(4, 3);
    const { written } = draw(model);
    for (const team of model.teams) {
      expect(written()).toContain(team.name);
      for (const player of team.players) {
        expect(written()).toContain(player.name);
      }
    }
    // Prices in points, the dearest first.
    expect(written()).toContain("1,300 pts");
    expect(written()).toContain("1,100 pts");
    expect(written().filter((t) => t === "Total spent")).toHaveLength(4);
    expect(written()).toContain("25,000 pts");
    expect(written()).toContain("25,003 pts");
    expect(written().filter((t) => t === "3 players")).toHaveLength(4);
  });

  it("writes amounts as money when the auction is in money", () => {
    const { written } = draw(modelOf(2, 2, { unit: "money", currency: "₹" }));
    expect(written()).toContain("₹1,200");
    expect(written()).toContain("₹25,000");
    expect(written().join(" ")).not.toContain("pts");
  });

  it("keeps every line of a card inside it", () => {
    const model = modelOf(12, 16);
    const { texts, layout } = draw(model);
    for (const card of layout.cards) {
      const team = model.teams[card.team]!;
      const last = texts.find((t) => t.text === team.players.at(-1)!.name)!;
      expect(last.x).toBeGreaterThanOrEqual(card.x);
      expect(last.y).toBeGreaterThan(card.y);
      expect(last.y + layout.font).toBeLessThan(card.y + card.h);
    }
  });

  it("shortens a long name to the room beside its price", () => {
    const model = modelOf(4, 2);
    model.teams[0]!.players[0]!.name =
      "Venkataraghavan Srinivasaraghavan Chidambaram Subramaniam Iyer";
    model.teams[0]!.name =
      "The Royal Challengers Cricket and Sports Club of the Eastern Suburbs";
    const { written, layout } = draw(model);
    const card = layout.cards[0]!;
    const name = written().find((t) => t.startsWith("Venkataraghavan"))!;
    expect(name.endsWith("…")).toBe(true);
    // The name and its price share the card's width.
    expect((name.length + "1,200 pts".length) * 8).toBeLessThan(card.w - 40);
    const team = written().find((t) => t.startsWith("The Royal"))!;
    expect(team.endsWith("…")).toBe(true);
    expect(team.length * 8).toBeLessThan(card.w);
  });

  it("counts the players a long squad has no room for", () => {
    const model = modelOf(12, 30);
    const { written, layout } = draw(model);
    const card = layout.cards[0]!;
    expect(card.more).toBeGreaterThan(0);
    expect(written().filter((t) => t === `+${card.more} more`)).toHaveLength(
      12,
    );
    // Those it names, and not one past them.
    expect(written()).toContain(`Player 1.${card.shown}`);
    expect(written()).not.toContain(`Player 1.${card.shown + 1}`);
    expect(written().filter((t) => t === "30 players")).toHaveLength(12);
  });

  it("says so for a team with nobody yet", () => {
    const model = modelOf(2, 2);
    model.teams[1]!.players = [];
    const { written } = draw(model);
    expect(written()).toContain("No players yet");
    expect(written()).toContain("0 players");
  });

  it("ends on the link to the board and its QR code", () => {
    const qr = {} as HTMLImageElement;
    // Four full squads sit two by two: room for the link on one line.
    const { written, drawImage } = draw(modelOf(4, 16), qr);
    expect(written()).toContain(URL_);
    expect(written()).toContain("Scan for the auction board");
    expect(drawImage).toHaveBeenCalledWith(
      qr,
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("shows the whole link on two lines when the picture is narrow", () => {
    // Two teams stack: the picture is one card wide.
    const { written } = draw(modelOf(2, 3), {} as HTMLImageElement);
    expect(written()).not.toContain(URL_);
    const lines = written().filter((t) => URL_.includes(t) && t.length > 5);
    expect(lines.join("")).toBe(URL_);
    expect(lines).toHaveLength(2);
  });

  it("still draws without a QR code", () => {
    const { written, drawImage } = draw(modelOf(4, 16), null);
    expect(written()).toContain(URL_);
    expect(drawImage).not.toHaveBeenCalled();
  });
});

describe("auctionSquadsImageFile", () => {
  afterEach(() => {
    Object.defineProperty(document, "fonts", {
      value: undefined,
      configurable: true,
    });
    canvasMock.made.length = 0;
  });

  it("waits for the fonts, then draws a PNG named after the tournament", async () => {
    const fake = fakeContext();
    canvasMock.ctx = fake.ctx;
    canvasMock.qr = {};
    const load = vi.fn(async (font: string) => {
      fake.calls.push(`font ${font}`);
      return [];
    });
    Object.defineProperty(document, "fonts", {
      value: { load },
      configurable: true,
    });

    const file = await auctionSquadsImageFile(modelOf(12, 16), URL_);

    expect(file.name).toBe("winter-cup-squads.png");
    expect(file.type).toBe("image/png");
    expect(load).toHaveBeenCalledWith("600 20px Urbanist");
    expect(load).toHaveBeenCalledWith("600 20px Outfit");
    // Both faces are in before the first word is drawn, at the canvas's scale.
    const firstText = fake.calls.indexOf("fillText");
    expect(fake.calls.slice(0, firstText)).toEqual([
      "font 600 20px Urbanist",
      "font 600 20px Outfit",
      expect.stringMatching(/^scale /),
    ]);
    expect(fake.written()).toContain("Winter Cup");

    // One canvas, small enough for a phone to draw.
    expect(canvasMock.made).toHaveLength(1);
    const { width, height } = canvasMock.made[0]!;
    expect(width * height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(width).toBe(planSquadsImage(Array(12).fill(16)).width);
  });

  it("draws where the browser has no font loader, and without a name", async () => {
    canvasMock.ctx = fakeContext().ctx;
    canvasMock.qr = null;
    const model = { ...modelOf(2, 2), name: "  " };
    const file = await auctionSquadsImageFile(model, URL_);
    expect(file.name).toBe("auction-squads.png");
  });
});
