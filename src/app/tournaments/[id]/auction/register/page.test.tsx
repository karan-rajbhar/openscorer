import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

class NotFound extends Error {}
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new NotFound();
  },
}));

const loadTournament = vi.fn();
const loadAuctionData = vi.fn();
vi.mock("../../tournament-view", () => ({
  isTournamentId: (id: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
  loadTournament: (id: string) => loadTournament(id),
}));
vi.mock("../../auction-view", () => ({
  // The page reads the auction's own document alone (1 read).
  loadAuctionDoc: async (id: string) => (await loadAuctionData(id)).auction,
}));

import AuctionRegisterPage, { dynamic, metadata } from "./page";

const ID = "0a1b2c3d-1111-2222-3333-444455556666";

const auction = (over: Record<string, unknown> = {}) => ({
  auction: { id: ID, status: "setup", registration_open: true, ...over },
  pool: null,
  results: null,
  live: null,
});

async function open(id = ID) {
  render(await AuctionRegisterPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  loadTournament.mockReset();
  loadAuctionData.mockReset();
  loadTournament.mockResolvedValue({
    data: { id: ID, name: "Sunday League" },
    error: null,
  });
  loadAuctionData.mockResolvedValue(auction());
});

describe("the auction's registration page", () => {
  it("is rendered per request and kept out of search results", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata).toEqual({
      title: "Register for the auction",
      robots: { index: false, follow: false },
    });
  });

  it("shows the form while registration is open", async () => {
    await open();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Register for the auction",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sunday League")).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toHaveAttribute(
      "maxlength",
      "60",
    );
    expect(screen.getByLabelText(/^Note/)).toHaveAttribute("maxlength", "200");
    expect(screen.getByRole("button", { name: "Register" })).toBeEnabled();
    expect(
      screen.getByRole("link", { name: "Back to the tournament" }),
    ).toHaveAttribute("href", `/tournaments/${ID}`);
  });

  it("says registration is closed, with the way to the tournament", async () => {
    loadAuctionData.mockResolvedValue(auction({ registration_open: false }));
    await open();
    expect(
      screen.getByRole("heading", { name: "Registration is closed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "To be in the auction, ask the organiser of Sunday League.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to the tournament" }),
    ).toHaveAttribute("href", `/tournaments/${ID}`);
    expect(screen.queryByLabelText("Your name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
  });

  it("says so once the auction is over, link left open or not, with the way to the squads", async () => {
    loadAuctionData.mockResolvedValue(auction({ status: "finished" }));
    await open();
    expect(
      screen.getByRole("heading", { name: "The auction is over" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the squads" })).toHaveAttribute(
      "href",
      `/tournaments/${ID}/auction`,
    );
    // Nobody can be put in any more: the organiser cannot help.
    expect(screen.queryByText(/ask the organiser/)).toBeNull();
    expect(screen.queryByLabelText("Your name")).toBeNull();
  });

  it("is not found for a tournament without an auction, or none at all", async () => {
    loadAuctionData.mockResolvedValue({ ...auction(), auction: null });
    await expect(open()).rejects.toBeInstanceOf(NotFound);

    loadAuctionData.mockResolvedValue(auction());
    loadTournament.mockResolvedValue({ data: null, error: { code: "404" } });
    await expect(open()).rejects.toBeInstanceOf(NotFound);
  });

  it("reads nothing for an address that is not a tournament's", async () => {
    await expect(open("not-an-id")).rejects.toBeInstanceOf(NotFound);
    expect(loadTournament).not.toHaveBeenCalled();
    expect(loadAuctionData).not.toHaveBeenCalled();
  });
});
