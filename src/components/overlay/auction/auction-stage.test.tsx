import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => {} }));

import {
  demoAuction,
  DEMO_SPONSORS,
  type DemoState,
} from "~/app/overlay/auction/[auctionId]/demo-data";
import type { AmountUnit, AuctionData } from "~/lib/auction/types";
import { AUCTION_LOOK, PACKAGE_MANIFEST } from "../packages/manifest";
import { AuctionStage, type AuctionStageProps } from "./auction-stage";

const NOW = Date.parse("2026-12-16T10:00:00.000Z");
const LEAGUE = "Riverside Summer League";

/** The demo auction in `state`, drawn; an outcome just in is on air. */
function stage(
  state: DemoState,
  props: Partial<AuctionStageProps> = {},
  unit: AmountUnit = "money",
) {
  const data = demoAuction(state, NOW, unit);
  const fresh = state === "sold" || state === "unsold";
  const view = render(
    <AuctionStage
      data={data}
      ready
      cue={fresh ? data.live!.last : null}
      {...props}
    />,
  );
  return { data, ...view };
}

const viewOnAir = (container: HTMLElement) =>
  container
    .querySelector("[data-auction-view]")!
    .getAttribute("data-auction-view");

const onBlock = () => screen.getByRole("region", { name: "On the block" });
const teams = () =>
  within(screen.getByRole("list", { name: "Teams" })).getAllByRole("listitem");

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "Date",
    ],
  });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("AuctionStage: the player on the block", () => {
  it("shows the player, the standing bid and who holds it", () => {
    const { data, container } = stage("bidding");
    expect(viewOnAir(container)).toBe("lot");
    const lot = within(onBlock());
    const player = data.live!.lot!.name;
    expect(lot.getByRole("heading", { name: player })).toBeInTheDocument();
    expect(lot.getByText(`${LEAGUE} · Player auction`)).toBeInTheDocument();
    expect(
      lot.getByText(new RegExp(`· Lot ${data.live!.lot!.seq}$`)),
    ).toBeInTheDocument();
    expect(lot.getByText("Marquee")).toBeInTheDocument();
    expect(lot.getByText(/^All-rounder · .+-hand bat/)).toBeInTheDocument();
    // Batting, bowling and fielding side by side, a figure a row.
    for (const title of ["Batting", "Bowling", "Fielding"]) {
      expect(lot.getByRole("region", { name: title })).toBeInTheDocument();
    }
    const batting = within(lot.getByRole("region", { name: "Batting" }));
    expect(
      batting.getAllByRole("term").map((term) => term.textContent),
    ).toEqual([
      "Innings",
      "Runs",
      "Highest",
      "Average",
      "Strike rate",
      "4s / 6s",
    ]);
    expect(
      within(lot.getByRole("region", { name: "Bowling" })).getByText("Best")
        .nextSibling,
    ).toHaveTextContent(/^\d\/\d+$/);
    expect(lot.getByText("Base price").nextSibling).toHaveTextContent(
      "₹10,000",
    );

    expect(lot.getByText("Current bid")).toBeInTheDocument();
    const figure = container.querySelector("[data-animated-number]")!;
    expect(figure).toHaveTextContent("₹19,000");
    expect(figure).toHaveClass("tabular-nums");
    expect(lot.getByText("Quarry Lane Kites")).toBeInTheDocument();
    expect(lot.getByText("Next bid").nextSibling).toHaveTextContent("₹20,000");
    // What the team holding the bid would have if the hammer fell now.
    expect(lot.getByText("If sold now:").parentElement).toHaveTextContent(
      "If sold now: ₹2,000 left · 10 of 15 players",
    );
    // Where the auction stands, beside the lot's number.
    expect(lot.getByText(/ sold · .* · Lot \d+$/)).toBeInTheDocument();
  });

  it("lists the last few bids, newest first, beside a running clock", () => {
    stage("bidding");
    const bids = within(
      within(onBlock()).getByText("Last bids").parentElement!,
    ).getAllByRole("listitem");
    expect(bids.map((li) => li.textContent)).toEqual([
      "QLK₹19,000",
      "RR₹18,000",
      "HH₹17,000",
    ]);
  });

  it("says nobody has bid yet, with where the bidding starts", () => {
    stage("nobid");
    const lot = within(onBlock());
    expect(lot.getByText("No bid yet")).toBeInTheDocument();
    // The base price is the figure on the panel, and said once.
    expect(lot.getByText("Base price")).toBeInTheDocument();
    expect(lot.getAllByText("₹10,000")).toHaveLength(1);
    expect(lot.queryByText("Current bid")).toBeNull();
    expect(lot.queryByText("Last bids")).toBeNull();
    expect(lot.queryByText(/^Next bid/)).toBeNull();
    expect(lot.queryByRole("timer")).toBeNull();
  });

  it("counts the lot's clock down in plain figures, by the server's time", () => {
    stage("bidding");
    const clock = within(onBlock()).getByRole("timer");
    expect(clock).toHaveTextContent("0:24");
    expect(clock.className).not.toMatch(/animate|pulse/);
    act(() => vi.advanceTimersByTime(5_000));
    expect(clock).toHaveTextContent("0:19");
    act(() => vi.advanceTimersByTime(60_000));
    expect(clock).toHaveTextContent("0:00");
  });

  it("runs the clock behind for a delayed stream", () => {
    // This device is 4 s ahead of what it shows.
    stage("bidding", { clockOffsetMs: -4_000 });
    expect(within(onBlock()).getByRole("timer")).toHaveTextContent("0:28");
  });

  it("shows every team under the player: players, purse left, who can bid", () => {
    stage("bidding");
    const tiles = teams();
    expect(tiles).toHaveLength(10);
    const tile = (code: string) =>
      tiles.find((li) => within(li).queryByText(code))!;
    // No logo: the team's colour, and its short name once.
    expect(tile("RR").querySelector("img, [data-crest]")).toBeNull();

    expect(tile("RR")).toHaveAttribute("data-state", "open");
    expect(tile("RR")).toHaveTextContent("7/15");
    expect(tile("RR")).toHaveTextContent("₹32,000");

    expect(tile("QLK")).toHaveAttribute("data-state", "leading");
    expect(within(tile("QLK")).getByText("Holds the bid")).toBeInTheDocument();

    // Greyed, each for its own reason.
    for (const [code, why] of [
      ["MRM", "Squad full"],
      ["CSC", "Not enough left"],
      ["LL", "Must keep the rest for its squad"],
    ] as const) {
      expect(tile(code)).toHaveAttribute("data-state", "out");
      expect(within(tile(code)).getByText(why)).toBeInTheDocument();
      expect(tile(code).firstElementChild).toHaveClass("opacity-45");
    }
    expect(tile("RR").firstElementChild).not.toHaveClass("opacity-45");
  });

  it("names the teams in full while there is room for it", () => {
    const data = demoAuction("bidding", NOW);
    const few: AuctionData = {
      ...data,
      auction: { ...data.auction!, teams: data.auction!.teams.slice(0, 4) },
    };
    render(<AuctionStage data={few} ready cue={null} />);
    expect(
      within(teams()[0]!).getByText("Riverside Rangers"),
    ).toBeInTheDocument();
  });

  it("shows amounts as points when the auction counts in points", () => {
    const { container } = stage("bidding", {}, "points");
    const lot = within(onBlock());
    expect(container.querySelector("[data-animated-number]")).toHaveTextContent(
      "19,000 pts",
    );
    expect(lot.getByText("Next bid").nextSibling).toHaveTextContent(
      "20,000 pts",
    );
    expect(lot.getByText("Base price").nextSibling).toHaveTextContent(
      "10,000 pts",
    );
    expect(teams()[0]).toHaveTextContent("32,000 pts");
    expect(container).not.toHaveTextContent("₹");
  });

  it("notes a pause, with the clock stopped", () => {
    const { container } = stage("paused");
    expect(viewOnAir(container)).toBe("lot");
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(container.querySelector("[data-animated-number]")).toHaveTextContent(
      "₹19,000",
    );
  });

  it("waits for the next player when the lot view is held with nobody up", () => {
    const data = demoAuction("purses", NOW);
    const held: AuctionData = {
      ...data,
      live: { ...data.live!, screen: "lot" },
    };
    const { container } = render(<AuctionStage data={held} ready cue={null} />);
    expect(viewOnAir(container)).toBe("lot");
    expect(screen.getByText("Waiting for the next player")).toBeInTheDocument();
    expect(teams()).toHaveLength(10);
    expect(screen.queryByText("Paused")).toBeNull();
  });
});

describe("AuctionStage: the outcome of a lot", () => {
  it("announces a sale with the player, the team and the price", () => {
    const { data, container } = stage("sold");
    expect(viewOnAir(container)).toBe("sold");
    const card = screen.getByRole("status");
    expect(card).toHaveAttribute("data-outcome", "sold");
    // The word the room waits for, stamped above the name.
    expect(within(card).getByText("Sold")).toBeInTheDocument();
    expect(
      within(card).getByRole("heading", { name: data.live!.last!.name }),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Sold to Quarry Lane Kites for ₹19,000"),
    ).toBeInTheDocument();
    expect(within(card).getByText("QLK")).toBeInTheDocument();
    // The buying team's purse and squad with the player in it.
    expect(
      within(card).getByText(
        /^Quarry Lane Kites now: ₹[\d,]+ left · \d+ of 15 players$/,
      ),
    ).toBeInTheDocument();
    // It has the screen to itself.
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("list", { name: "Teams" })).toBeNull();
  });

  it("words the price in points too", () => {
    stage("sold", {}, "points");
    expect(
      screen.getByText("Sold to Quarry Lane Kites for 19,000 pts"),
    ).toBeInTheDocument();
  });

  it("says when a player goes unsold", () => {
    const { data } = stage("unsold");
    const card = screen.getByRole("status");
    expect(card).toHaveAttribute("data-outcome", "unsold");
    expect(
      within(card).getByRole("heading", {
        name: `${data.live!.last!.name} goes unsold`,
      }),
    ).toBeInTheDocument();
    expect(within(card).queryByText(/Sold to/)).toBeNull();
  });

  it("plays over a view the auctioneer is holding", () => {
    const data = demoAuction("sold", NOW);
    const held: AuctionData = {
      ...data,
      live: { ...data.live!, screen: "squads" },
    };
    const { container, rerender } = render(
      <AuctionStage data={held} ready cue={held.live!.last} />,
    );
    expect(viewOnAir(container)).toBe("sold");
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Its time is up: back to the squads.
    rerender(<AuctionStage data={held} ready cue={null} />);
    act(() => vi.advanceTimersByTime(0));
    expect(viewOnAir(container)).toBe("squads");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("heading", { name: "Squads" })).toBeInTheDocument();
  });
});

describe("AuctionStage: purses and squads", () => {
  it("lists every team's purse between lots", () => {
    const { container } = stage("purses");
    expect(viewOnAir(container)).toBe("purses");
    expect(screen.getByRole("heading", { name: "Purses" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((th) => th.textContent),
    ).toEqual(["Team", "Players", "Spent", "Left", "Can bid up to"]);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(10);
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((td) => td.textContent);
    expect(
      within(rows[0]!).getByRole("rowheader", { name: "Riverside Rangers" }),
    ).toBeInTheDocument();
    expect(cells(rows[0]!)).toEqual(["7/15", "₹68,000", "₹32,000", "₹26,000"]);
    // A full squad may bid nothing more.
    expect(cells(rows[3]!)).toEqual(["15/15", "₹95,000", "₹5,000", "₹0"]);
    expect(
      screen.getByText(/^86 sold · \d+ to come · 3 unsold$/),
    ).toBeInTheDocument();
    for (const td of within(rows[0]!).getAllByRole("cell")) {
      expect(td).toHaveClass("tabular-nums");
    }
  });

  it("lists purses in points when the auction counts in points", () => {
    const { container } = stage("purses", {}, "points");
    expect(screen.getAllByRole("row")[1]).toHaveTextContent(
      "7/1568,000 pts32,000 pts26,000 pts",
    );
    expect(container).not.toHaveTextContent("₹");
  });

  it("shows every squad once the auction is over, dearest first", () => {
    const { container } = stage("squads");
    expect(viewOnAir(container)).toBe("squads");
    expect(
      screen.getByRole("heading", { name: "Final squads" }),
    ).toBeInTheDocument();
    const squad = within(
      screen.getByRole("region", { name: "Riverside Rangers" }),
    );
    expect(squad.getByText("15/15")).toBeInTheDocument();
    const players = squad.getAllByRole("listitem");
    // Ten squads of fifteen fit whole.
    expect(players).toHaveLength(15);
    expect(screen.queryByText(/more$/)).toBeNull();
    const prices = players.map((li) =>
      Number(li.lastElementChild!.textContent!.replace(/[^\d]/g, "")),
    );
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
    expect(prices[0]).toBe(16_000);
    expect(
      screen.getAllByRole("region").filter((el) => el.tagName === "SECTION"),
    ).toHaveLength(10);
  });

  it("ends a squad in a count rather than overflowing the canvas", () => {
    const data = demoAuction("squads", NOW);
    // Fourteen teams take three rows of the board: nine lines each.
    const more = Array.from({ length: 4 }, (_, i) => ({
      ...data.auction!.teams[0]!,
      id: `x${i}`,
      name: `Extra ${i}`,
    }));
    const crowded: AuctionData = {
      ...data,
      auction: {
        ...data.auction!,
        teams: [...data.auction!.teams, ...more],
      },
    };
    render(<AuctionStage data={crowded} ready cue={null} />);
    const squad = within(
      screen.getByRole("region", { name: "Riverside Rangers" }),
    );
    const lines = squad.getAllByRole("listitem");
    expect(lines).toHaveLength(9);
    expect(lines[8]).toHaveTextContent("+7 more");
    expect(
      within(screen.getByRole("region", { name: "Extra 0" })).getByText(
        "No players yet",
      ),
    ).toBeInTheDocument();
  });

  it("calls them squads, not final, while the auction runs", () => {
    const data = demoAuction("purses", NOW);
    render(
      <AuctionStage
        data={{ ...data, live: { ...data.live!, screen: "squads" } }}
        ready
        cue={null}
      />,
    );
    expect(screen.getByRole("heading", { name: "Squads" })).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("region", { name: "Mill Road Mavericks" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(15);
  });
});

describe("AuctionStage: before the auction, and around it", () => {
  it("holds quietly until the auction starts", () => {
    const { container } = stage("waiting");
    expect(viewOnAir(container)).toBe("holding");
    expect(screen.getByRole("heading", { name: LEAGUE })).toBeInTheDocument();
    expect(screen.getByText("Auction starts soon")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("!");
  });

  it("shows the room a QR code of the board while it waits", () => {
    stage("waiting", { boardQr: "data:image/png;base64,AAAA" });
    expect(
      screen.getByRole("img", { name: "QR code of the auction's page" }),
    ).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(
      screen.getByText(/Team owners: scan, sign in and bid/),
    ).toBeInTheDocument();
  });

  it("names the tournament before any auction document is there", () => {
    render(
      <AuctionStage
        data={{ auction: null, pool: null, results: null, live: null }}
        ready
        cue={null}
        title="Winter Cup"
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Winter Cup" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Auction starts soon")).toBeInTheDocument();
  });

  it("says when the link names no tournament, instead of a holding card", () => {
    render(
      <AuctionStage
        data={{ auction: null, pool: null, results: null, live: null }}
        ready
        cue={null}
        missing
      />,
    );
    expect(
      screen.getByText(/does not match a OpenScorer auction/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Auction starts soon")).toBeNull();
  });

  it("draws nothing until the documents are in", () => {
    const { container } = stage("bidding", {
      ready: false,
      sponsors: DEMO_SPONSORS,
    });
    expect(viewOnAir(container)).toBe("none");
    expect(container).toHaveTextContent("");
  });

  it("shows the tournament's sponsors in the corner", () => {
    stage("bidding", { sponsors: DEMO_SPONSORS });
    expect(screen.getByText(DEMO_SPONSORS[0]!.name)).toBeInTheDocument();
  });

  it("has nothing to click or type in, in any view", () => {
    for (const state of [
      "bidding",
      "nobid",
      "paused",
      "sold",
      "unsold",
      "purses",
      "squads",
      "waiting",
    ] as const) {
      const { container, unmount } = stage(state, { sponsors: DEMO_SPONSORS });
      expect(
        container.querySelectorAll(
          "a, button, input, select, textarea, [role=button], [tabindex]",
        ),
      ).toHaveLength(0);
      unmount();
    }
  });

  it("draws the safe-zone guides only when asked", () => {
    stage("bidding");
    expect(screen.queryByRole("img", { name: /Safe-zone/ })).toBeNull();
    stage("bidding", { showSafeZone: true });
    expect(screen.getByRole("img", { name: /Safe-zone/ })).toBeInTheDocument();
  });
});

describe("AuctionStage: looks and the canvas", () => {
  it.each([AUCTION_LOOK, ...PACKAGE_MANIFEST].map((look) => look.id))(
    "draws every view in the look %s",
    (id) => {
      for (const state of [
        "bidding",
        "sold",
        "unsold",
        "purses",
        "squads",
        "waiting",
      ] as const) {
        const { container, data, unmount } = stage(state, {
          theme: id,
          sponsors: DEMO_SPONSORS,
        });
        expect(container.querySelector("[data-package]")).toHaveAttribute(
          "data-package",
          id,
        );
        expect(viewOnAir(container)).not.toBe("none");
        if (state !== "sold" && state !== "unsold") {
          expect(container).toHaveTextContent(data.auction!.name);
        }
        // The look's palette reaches the stage.
        const root = container.querySelector<HTMLElement>("[data-package]")!;
        expect(root.style.getPropertyValue("--ov-bar")).not.toBe("");
        // Caps come from the look, never from the copy; its own has none.
        const heading = container.querySelector("h2")!;
        expect(heading.className.includes("uppercase")).toBe(
          id !== AUCTION_LOOK.id,
        );
        expect(container).not.toHaveTextContent("!");
        unmount();
      }
    },
  );

  it("draws a 1920x1080 canvas at scale 1 in a 1920x1080 window", () => {
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 1080);
    try {
      const { container } = stage("bidding");
      const canvas = container.querySelector<HTMLElement>(
        "[data-auction-canvas]",
      )!;
      expect(canvas.style.width).toBe("1920px");
      expect(canvas.style.height).toBe("1080px");
      expect(canvas.style.transform).toBe("translate(-50%, -50%) scale(1)");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("scales the canvas to fit any window, and again when it changes", () => {
    vi.stubGlobal("innerWidth", 960);
    vi.stubGlobal("innerHeight", 800);
    try {
      const { container } = stage("bidding");
      const canvas = container.querySelector<HTMLElement>(
        "[data-auction-canvas]",
      )!;
      // The width is the tighter side.
      expect(canvas.style.transform).toBe("translate(-50%, -50%) scale(0.5)");
      vi.stubGlobal("innerWidth", 3840);
      vi.stubGlobal("innerHeight", 1620);
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      expect(canvas.style.transform).toBe("translate(-50%, -50%) scale(1.5)");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is transparent for OBS, and paints a backdrop for a projector", () => {
    const { container, unmount } = stage("bidding");
    const page = () =>
      container.querySelector<HTMLElement>("[data-auction-screen]")!;
    expect(page().style.background).toBe("transparent");
    unmount();
    const lit = stage("bidding", { backdrop: "#0c0e1f" });
    expect(
      lit.container.querySelector<HTMLElement>("[data-auction-screen]")!.style
        .background,
    ).toBe("rgb(12, 14, 31)");
  });
});

describe("a team's picture on the big screen", () => {
  it("has white behind it and no frame in the team's colour, wherever it is", () => {
    for (const state of ["bidding", "sold", "purses", "squads"] as const) {
      const data = demoAuction(state, NOW, "money");
      const auction = {
        ...data.auction!,
        teams: data.auction!.teams.map((t) => ({
          ...t,
          logo_url: `https://example.com/${t.id}.png`,
        })),
      };
      const { container, unmount } = render(
        <AuctionStage
          data={{ ...data, auction }}
          ready
          cue={state === "sold" ? data.live!.last : null}
        />,
      );
      const pictures = [
        ...container.querySelectorAll<HTMLImageElement>('img[src*="example.com"]'),
      ];
      expect(pictures.length, state).toBeGreaterThan(0);
      for (const picture of pictures) {
        expect(picture).toHaveClass("bg-white", "h-full", "w-full");
        // The badge is white with a picture in it, and holds no padding
        // for its own colour to show through.
        const badge = picture.parentElement!;
        expect(badge.className).toContain("has-[img]:bg-white!");
        expect(badge.className).not.toMatch(/(^|\s)p[xy]?-/);
      }
      unmount();
    }
  });
});
