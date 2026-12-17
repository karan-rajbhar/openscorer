import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { formatAmount } from "~/lib/auction/format";
import { buildAuctionReport, type AuctionReport } from "~/lib/auction/report";
import { defaultRules } from "~/lib/auction/rules";
import type {
  AuctionData,
  AuctionRules,
  AuctionTeam,
  PoolPlayer,
  Sale,
  SaleKind,
  Trade,
  UnsoldEntry,
} from "~/lib/auction/types";
import {
  AuctionReportView,
  ROW_PX,
  SHEETS,
  SQUAD_ROWS,
  TITLE_PX,
} from "./auction-report-view";

vi.mock("./report-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./report-pdf")>()),
  buildReportPdf: vi.fn(() => new Promise(() => {})),
}));

const at = "2026-12-16T10:00:00.000Z";
const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 100,
  min_squad: 2,
  max_squad: 40,
  categories: [
    { id: "m", name: "Marquee", base_price: 500, max_per_team: null },
  ],
};

const team = (id: string, name: string): AuctionTeam => ({
  id,
  name,
  short_name: null,
  logo_url: null,
  primary_color: null,
  owners: [],
});

const player = (
  id: string,
  name: string,
  over: Partial<PoolPlayer> = {},
): PoolPlayer => ({
  id,
  name,
  username: null,
  avatar_url: null,
  role: null,
  batting_hand: null,
  bowling_style: null,
  category_id: null,
  base_price: null,
  stats: null,
  ...over,
});

const sale = (
  player_id: string,
  name: string,
  team_id: string,
  price: number,
  kind: SaleKind = "bid",
  category_id: string | null = null,
): Sale => ({
  player_id,
  name,
  team_id,
  price,
  lot: 1,
  kind,
  category_id,
  at,
});

function reportOf({
  teams = [team("a", "Lions"), team("b", "Tigers")],
  players = [] as PoolPlayer[],
  sales,
  unsold = [] as UnsoldEntry[],
  trades = [] as Trade[],
  adjustments = {} as Record<string, number>,
  unit = "points" as AuctionRules["unit"],
  status = "finished" as const,
}: {
  teams?: AuctionTeam[];
  players?: PoolPlayer[];
  sales: Sale[];
  unsold?: UnsoldEntry[];
  trades?: Trade[];
  adjustments?: Record<string, number>;
  unit?: AuctionRules["unit"];
  status?: "finished" | "live";
}): AuctionReport {
  const data: AuctionData = {
    auction: {
      id: "t1",
      tournament_id: "t1",
      name: "Winter Cup",
      status,
      rules: { ...rules, unit },
      teams,
      registration_open: false,
      squads_synced_at: null,
      run: 1,
      created_by: null,
      created_at: at,
      updated_at: at,
      version: 1,
    },
    pool: { id: "t1", players, version: 1, updated_at: at },
    results: {
      id: "t1",
      sales,
      unsold,
      trades,
      adjustments,
      version: 1,
      updated_at: at,
    },
    live: null,
  };
  return buildAuctionReport(data)!;
}

const small = () =>
  reportOf({
    players: [
      player("p1", "Zoya", { role: "all_rounder", category_id: "m" }),
      player("p2", "Asha", { role: "batter" }),
      player("p3", "Meera"),
      player("p4", "Bala"),
    ],
    sales: [
      sale("p1", "Zoya", "a", 1_200, "bid", "m"),
      sale("p2", "Asha", "b", 400, "pre"),
      sale("p3", "Meera", "b", 900, "direct"),
      sale("p4", "Bala", "a", 300),
    ],
    unsold: [
      { player_id: "p5", name: "Dev", lot: 4, rounds: 2, at },
      { player_id: "p6", name: "Chitra", lot: 5, rounds: 1, at },
    ],
    adjustments: { a: 250, b: -250 },
    trades: [
      {
        id: "tr1",
        a: { team_id: "a", player_ids: ["p2"] },
        b: { team_id: "b", player_ids: ["p4"] },
        a_pays_b: 250,
        note: "Agreed by both captains",
        by: "u1",
        at,
      },
    ],
  });

function view(report: AuctionReport) {
  return render(
    <AuctionReportView
      report={report}
      club="Unity Cricket Club"
      boardUrl="https://cricscore.example/tournaments/t1/auction"
      generated="16 Dec 2026"
      fileName="Winter Cup – auction results 2026-12-16.pdf"
      qrDataUrl="data:image/png;base64,AA=="
    />,
  );
}

const pagesOf = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>(".report-page"),
];

/** The block (a `section`) under the heading `name`. */
const block = (name: string) =>
  screen.getByRole("heading", { level: 3, name }).closest("section")!;

/** Each body row's cells, as text. */
const rowsOf = (el: HTMLElement) =>
  [...el.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
  );

describe("AuctionReportView", () => {
  it("opens on the summary: the tournament, the totals, every team and the biggest buys", () => {
    const { container } = view(small());
    const first = pagesOf(container)[0]!;
    expect(
      within(first).getByRole("heading", { level: 1, name: "Winter Cup" }),
    ).toBeInTheDocument();
    expect(within(first).getAllByText("Auction results")).toHaveLength(1);
    expect(
      within(first).getByText(/2 teams · 4 players sold · 16 Dec 2026/),
    ).toBeInTheDocument();
    expect(within(first).getByText("Unity Cricket Club")).toBeInTheDocument();

    const tiles = first.querySelector<HTMLElement>(".grid")!;
    const tile = (label: string) =>
      within(tiles).getByText(label).parentElement!.parentElement!;
    expect(tile("Teams")).toHaveTextContent("2");
    expect(tile("Players sold")).toHaveTextContent("4");
    expect(tile("Unsold")).toHaveTextContent("2");
    // 1,200 + 300 + 250 paid, and 400 + 900 less the 250 received.
    expect(tile("Total spent")).toHaveTextContent("2,800 pts");

    expect(rowsOf(block("Teams"))).toEqual([
      ["Lions", "2", "1,750 pts", "8,250 pts"],
      ["Tigers", "2", "1,050 pts", "8,950 pts"],
    ]);
    expect(block("Teams")).toHaveTextContent("Purse 10,000 pts each");
    expect(rowsOf(block("Biggest buys"))).toEqual([
      ["1Zoya", "1,200 pts", "Lions"],
      ["2Meera", "900 pts", "Tigers"],
      ["3Asha", "400 pts", "Tigers"],
      ["4Bala", "300 pts", "Lions"],
    ]);
    // The summary has no running header; it is the first thing read.
    expect(first).not.toHaveAttribute("data-running-header");
  });

  it("lists each squad with the price, role, category and how each player joined", () => {
    view(small());
    const lions = block("Lions");
    expect(lions).toHaveAttribute("data-sheet-label", "Lions");
    expect(lions).toHaveTextContent(
      "2 players · Spent 1,750 pts · Left 8,250 pts",
    );
    expect(
      within(lions)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Player", "Price", "Role", "Category", "Joined"]);
    expect(rowsOf(lions)).toEqual([
      ["1Zoya", "1,200 pts", "All-rounder", "Marquee", "Bid"],
      ["2Bala", "300 pts", "—", "—", "Bid"],
    ]);
    expect(lions).toHaveTextContent(
      "Spent includes 250 pts paid to other teams in trades.",
    );

    const tigers = block("Tigers");
    expect(rowsOf(tigers)).toEqual([
      ["1Meera", "900 pts", "—", "—", "Placed by the organiser"],
      ["2Asha", "400 pts", "Batter", "—", "Placed before the auction"],
    ]);
    expect(tigers).toHaveTextContent(
      "Spent is less the 250 pts received from other teams in trades.",
    );
  });

  it("lists the unsold players and the trades", () => {
    view(small());
    const unsold = block("Unsold players");
    expect(unsold).toHaveTextContent("2 players");
    expect(
      within(unsold)
        .getAllByRole("rowheader")
        .map((r) => r.parentElement!.textContent),
    ).toEqual(["Chitra1", "Dev2"]);

    const trades = block("Trades");
    expect(trades).toHaveTextContent("1 trade");
    expect(
      within(trades)
        .getByText(/^Trade 1 ·/)
        .closest("th"),
    ).toHaveTextContent("Agreed by both captains");
    expect(rowsOf(trades).slice(1)).toEqual([
      ["Asha", "Lions", "Tigers", ""],
      ["Bala", "Tigers", "Lions", ""],
      ["Payment", "Lions", "Tigers", "250 pts"],
    ]);
  });

  it("leaves out what the auction does not have", () => {
    view(
      reportOf({
        sales: [sale("p3", "Meera", "a", 900)],
        players: [player("p3", "Meera")],
      }),
    );
    expect(
      screen.queryByRole("heading", { name: /unsold players/i }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: /trades/i })).toBeNull();
    // No role or category known: no empty columns.
    expect(
      within(block("Lions"))
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Player", "Price", "Joined"]);
    // A team nobody joined yet is still listed.
    expect(block("Tigers")).toHaveTextContent("No players yet.");
    expect(block("Tigers").querySelector("table")).toBeNull();
  });

  it("shows amounts as money when the auction is in money", () => {
    const { container } = view(
      reportOf({ sales: [sale("p3", "Meera", "a", 125_000)], unit: "money" }),
    );
    expect(rowsOf(block("Lions"))).toEqual([["1Meera", "₹1,25,000", "Bid"]]);
    expect(block("Lions")).toHaveTextContent("Spent ₹1,25,000");
    expect(block("Teams")).toHaveTextContent("Purse ₹10,000 each");
    // The tile has the short figure, with the full one under it.
    const tile = screen.getByText("Total spent").parentElement!.parentElement!;
    expect(tile).toHaveTextContent(
      formatAmount(
        125_000,
        { unit: "money", currency: "₹" },
        { compact: true },
      ),
    );
    expect(tile).toHaveTextContent("₹1,25,000");
    expect(container).not.toHaveTextContent("pts");
  });

  it("says so while the auction is still open", () => {
    view(reportOf({ sales: [sale("p3", "Meera", "a", 900)], status: "live" }));
    expect(
      screen.getByText("Player auction, still open: the results so far"),
    ).toBeInTheDocument();
  });

  it("ends on the link to the auction board, once, kept with the last block", () => {
    const { container } = view(small());
    const pages = pagesOf(container);
    expect(screen.getAllByText("CricScore auction results")).toHaveLength(1);
    const last = pages.at(-1)!;
    expect(
      within(last).getByText(
        "https://cricscore.example/tournaments/t1/auction",
      ),
    ).toBeInTheDocument();
    expect(
      within(last).getByAltText("QR code linking to this auction"),
    ).toBeInTheDocument();
    // No sheet holds the link alone: it cannot be cut from the trades.
    const kept = last.querySelector("footer")!.parentElement!;
    expect(kept).toHaveAttribute("data-keep-whole");
    expect(kept).toContainElement(block("Trades"));
    expect(kept.lastElementChild!.tagName).toBe("FOOTER");
  });

  it("leaves the link to the next sheet after a block that fills one", () => {
    const sales = Array.from({ length: SQUAD_ROWS }, (_, i) =>
      sale(`p${i}`, `Player ${i + 1}`, "a", 500 - i),
    );
    const { container } = view(
      reportOf({ teams: [team("a", "Lions")], sales }),
    );
    const footer = container.querySelector("footer")!;
    expect(footer.parentElement!.tagName).toBe("ARTICLE");
    expect(footer.previousElementSibling).toBe(block("Lions"));
  });

  it("starts every page after the summary on a new sheet, under the running header", () => {
    const { container } = view(small());
    const pages = pagesOf(container);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]!.className).not.toContain("break-before-page");
    for (const page of pages.slice(1)) {
      expect(page.className).toContain("break-before-page");
      expect(page).toHaveAttribute("data-running-header");
    }
    expect(container.querySelector("[data-report-heading]")!.textContent).toBe(
      "Winter Cup · Auction results · 16 Dec 2026",
    );
  });

  it("lets a long name wrap, since the PDF cannot clip it", () => {
    view(small());
    const name = within(block("Lions")).getByText("Zoya");
    expect(name.className).not.toContain("truncate");
    expect(name.className).toContain("break-words");
  });

  describe("a big auction", () => {
    // 10 teams of 15, and 40 players nobody bid for.
    const teams = Array.from({ length: 10 }, (_, t) =>
      team(`t${t}`, `Team ${t + 1}`),
    );
    const sales = teams.flatMap((t, ti) =>
      Array.from({ length: 15 }, (_, i) =>
        sale(`${t.id}-p${i}`, `Player ${ti + 1}.${i + 1}`, t.id, 600 - i * 10),
      ),
    );
    const unsold = Array.from({ length: 40 }, (_, i) => ({
      player_id: `u${i}`,
      name: `Unsold ${String(i + 1).padStart(2, "0")}`,
      lot: 200 + i,
      rounds: 1 + (i % 2),
      at,
    }));
    const big = () => reportOf({ teams, sales, unsold });

    /** A page's height as the sheet plan counts it. */
    const estimate = (page: HTMLElement) => {
      const sections = [...page.querySelectorAll("section")];
      return sections.reduce((px, section) => {
        const tables = [...section.querySelectorAll("table")];
        const rows = Math.max(
          0,
          ...tables.map((t) => t.querySelectorAll("tbody tr").length),
        );
        return px + TITLE_PX + rows * ROW_PX + SHEETS.gap;
      }, 0);
    };

    it("keeps every page of the PDF to a few sheets", () => {
      const { container } = view(big());
      const pages = pagesOf(container);
      // The summary, then six sheets: five of squads, and the unsold
      // players with the link.
      expect(pages).toHaveLength(3);
      for (const page of pages.slice(1)) {
        expect(estimate(page)).toBeLessThanOrEqual(
          SHEETS.perPage * SHEETS.sheet,
        );
      }
      // Two squads of 15 share a sheet: six of them to a page.
      expect(pages[1]!.querySelectorAll("section")).toHaveLength(6);
      // No block is taller than a sheet, so none is ever cut.
      for (const section of container.querySelectorAll("section")) {
        expect(section).toHaveAttribute("data-keep-whole");
        for (const table of section.querySelectorAll("table")) {
          expect(table.querySelectorAll("tbody tr").length).toBeLessThanOrEqual(
            SQUAD_ROWS,
          );
        }
      }
    });

    it("names every player once, in the squads' order, and every unsold player", () => {
      const { container } = view(big());
      const squads = pagesOf(container)
        .slice(1)
        .flatMap((page) => [...page.querySelectorAll("section")])
        .filter((s) => s.getAttribute("data-sheet-label")?.startsWith("Team "));
      expect(squads).toHaveLength(10);
      const names = squads.flatMap((s) =>
        within(s)
          .getAllByRole("rowheader")
          .map((r) => r.textContent),
      );
      expect(names).toHaveLength(150);
      expect(names.slice(0, 2)).toEqual(["1Player 1.1", "2Player 1.2"]);
      expect(new Set(names).size).toBe(150);

      const passed = within(block("Unsold players")).getAllByRole("rowheader");
      expect(passed).toHaveLength(40);
      // Two columns, read down the first and then the second.
      expect(block("Unsold players").querySelectorAll("table")).toHaveLength(2);
      expect(passed[0]).toHaveTextContent("Unsold 01");
      expect(passed[20]).toHaveTextContent("Unsold 21");
    });

    it("continues a very long squad in a second block, numbered on", () => {
      const lone = [team("a", "Lions")];
      const forty = Array.from({ length: 40 }, (_, i) =>
        sale(`p${i}`, `Player ${i + 1}`, "a", 200 - i),
      );
      view(reportOf({ teams: lone, sales: forty }));
      const firstBlock = block("Lions");
      const second = block("Lions (continued)");
      expect(within(firstBlock).getAllByRole("rowheader")).toHaveLength(20);
      const rest = within(second).getAllByRole("rowheader");
      expect(rest).toHaveLength(20);
      expect(rest[0]).toHaveTextContent("21Player 21");
      // The totals are said once; both blocks name the team in the header.
      expect(second).not.toHaveTextContent("Spent");
      expect(second).toHaveAttribute("data-sheet-label", "Lions");
    });
  });
});
