import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionData, Sale } from "~/lib/auction/types";

vi.mock("server-only", () => ({}));

class NotFound extends Error {}
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new NotFound();
  },
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-host": "openscorer.example",
      "x-forwarded-proto": "https",
    }),
}));

const qr = vi.hoisted(() => ({ toDataURL: vi.fn() }));
vi.mock("qrcode", () => ({ default: qr }));

// The PDF is built in the browser from the page as drawn: not here.
vi.mock("~/components/report/report-pdf", async (original) => ({
  ...(await original<typeof import("~/components/report/report-pdf")>()),
  buildReportPdf: () => new Promise(() => {}),
}));

const loadTournament = vi.fn();
const loadAuctionData = vi.fn();
vi.mock("../../tournament-view", () => ({
  isTournamentId: (id: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
  loadTournament: (id: string) => loadTournament(id),
}));
vi.mock("../../auction-view", () => ({
  loadAuctionData: (id: string) => loadAuctionData(id),
}));

import AuctionReportPage, { dynamic, metadata } from "./page";

const ID = "0a1b2c3d-1111-2222-3333-444455556666";
const at = "2026-12-16T10:00:00.000Z";
const BOARD = `https://openscorer.example/tournaments/${ID}/auction`;

const sale = (player_id: string, name: string, price: number): Sale => ({
  player_id,
  name,
  team_id: "a",
  price,
  lot: 1,
  kind: "bid",
  category_id: null,
  at,
});

function dataOf(sales: Sale[]): AuctionData {
  return {
    auction: {
      id: ID,
      tournament_id: ID,
      name: "Sunday League (old name)",
      status: "finished",
      rules: defaultRules(),
      teams: [
        {
          id: "a",
          name: "Lions",
          short_name: null,
          logo_url: null,
          primary_color: null,
          owners: [],
        },
      ],
      registration_open: false,
      squads_synced_at: null,
      run: 1,
      created_by: null,
      created_at: at,
      updated_at: at,
      version: 1,
    },
    pool: null,
    results: {
      id: ID,
      sales,
      unsold: [],
      trades: [],
      adjustments: {},
      version: 1,
      updated_at: at,
    },
    live: null,
  };
}

const open = async (id = ID) =>
  render(await AuctionReportPage({ params: Promise.resolve({ id }) }));

beforeEach(() => {
  loadTournament.mockReset();
  loadAuctionData.mockReset();
  qr.toDataURL.mockReset();
  qr.toDataURL.mockResolvedValue("data:image/png;base64,AA==");
  loadTournament.mockResolvedValue({
    data: {
      id: ID,
      name: "Sunday League",
      club: { id: "c1", name: "Unity Cricket Club" },
    },
    error: null,
  });
  loadAuctionData.mockResolvedValue(dataOf([sale("p1", "Zoya", 1_200)]));
});

describe("the auction's report page", () => {
  it("is rendered per request, named without a read and kept out of search results", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata).toEqual({
      title: "Auction report",
      robots: { index: false, follow: false },
    });
  });

  it("shows the results under the tournament's name today, with its club", async () => {
    await open();
    expect(
      screen.getByRole("heading", { level: 1, name: "Sunday League" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Unity Cricket Club")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Lions" }),
    ).toBeInTheDocument();
    // Among the biggest buys, and in the squad.
    expect(screen.getAllByRole("rowheader", { name: /Zoya/ })).toHaveLength(2);
    expect(loadTournament).toHaveBeenCalledWith(ID);
    expect(loadAuctionData).toHaveBeenCalledWith(ID);
  });

  it("links and codes the auction board at the address people use", async () => {
    await open();
    expect(screen.getByText(BOARD)).toBeInTheDocument();
    expect(qr.toDataURL).toHaveBeenCalledTimes(1);
    expect(qr.toDataURL.mock.calls[0]![0]).toBe(BOARD);
    expect(
      screen.getByAltText("QR code linking to this auction"),
    ).toHaveAttribute("src", "data:image/png;base64,AA==");
    // The PDF is named after the tournament.
    expect(
      screen
        .getByRole("button", { name: "Preparing PDF…" })
        .getAttribute("data-file-name"),
    ).toMatch(/^Sunday League – auction results \d{4}-\d{2}-\d{2}\.pdf$/);
  });

  it("needs no club", async () => {
    loadTournament.mockResolvedValue({
      data: { id: ID, name: "Sunday League", club: null },
      error: null,
    });
    await open();
    expect(
      screen.getByRole("heading", { level: 1, name: "Sunday League" }),
    ).toBeInTheDocument();
  });

  it("is not found for an id that is no tournament's, without a read", async () => {
    await expect(open("auction")).rejects.toBeInstanceOf(NotFound);
    expect(loadTournament).not.toHaveBeenCalled();
    expect(loadAuctionData).not.toHaveBeenCalled();
  });

  it("is not found without the tournament, its auction or anyone placed", async () => {
    loadTournament.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(open()).rejects.toBeInstanceOf(NotFound);

    loadTournament.mockResolvedValue({
      data: { id: ID, name: "Sunday League", club: null },
      error: null,
    });
    loadAuctionData.mockResolvedValue({
      auction: null,
      pool: null,
      results: null,
      live: null,
    });
    await expect(open()).rejects.toBeInstanceOf(NotFound);

    loadAuctionData.mockResolvedValue(dataOf([]));
    await expect(open()).rejects.toBeInstanceOf(NotFound);
    expect(qr.toDataURL).not.toHaveBeenCalled();
  });
});
