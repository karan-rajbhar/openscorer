import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionData, Sale } from "~/lib/auction/types";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// The canvas is not jsdom's to draw: the menu is what is under test.
const drawn = vi.hoisted(() => ({ auctionSquadsImageFile: vi.fn() }));
vi.mock("./squads-share-image", () => drawn);

const sharing = vi.hoisted(() => ({
  shareImage: vi.fn(),
  downloadFile: vi.fn(),
}));
vi.mock("~/lib/share-match", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/share-match")>()),
  shareImage: sharing.shareImage,
  downloadFile: sharing.downloadFile,
}));

const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));

import { AuctionShareMenu } from "./auction-share-menu";

const at = "2026-12-16T10:00:00.000Z";
const url = `${window.location.origin}/tournaments/t1/auction`;
const file = new File(["png"], "winter-cup-squads.png", { type: "image/png" });

function dataOf(sales: Sale[]): AuctionData {
  return {
    auction: {
      id: "t1",
      tournament_id: "t1",
      name: "Winter Cup",
      status: "live",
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
      id: "t1",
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

const nobody = dataOf([]);
const placed = dataOf([
  {
    player_id: "p1",
    name: "Zoya",
    team_id: "a",
    price: 1_200,
    lot: 1,
    kind: "bid",
    category_id: null,
    at,
  },
]);

function setNavigator(key: "share" | "clipboard", value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true });
}

function open(data: AuctionData) {
  render(
    <AuctionShareMenu
      tournamentId="t1"
      tournamentName="Winter Cup"
      data={data}
    />,
  );
  fireEvent.pointerDown(screen.getByRole("button", { name: "Share" }), {
    button: 0,
    ctrlKey: false,
  });
}

const item = (name: string) => screen.findByRole("menuitem", { name });

describe("AuctionShareMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    drawn.auctionSquadsImageFile.mockResolvedValue(file);
    sharing.shareImage.mockResolvedValue("downloaded");
  });
  afterEach(() => {
    setNavigator("share", undefined);
    setNavigator("clipboard", undefined);
  });

  it("holds the board link, the squads image and the report behind one button", async () => {
    open(placed);
    for (const name of [
      "Share the board link",
      "Squads image",
      "Auction report",
    ]) {
      expect(await item(name)).toBeInTheDocument();
    }
  });

  it("offers only the link until someone has been placed", async () => {
    open(nobody);
    expect(await item("Share the board link")).not.toHaveAttribute(
      "aria-disabled",
    );
    expect(await item("Squads image")).toHaveAttribute("aria-disabled", "true");
    expect(await item("Auction report")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    // Nothing to draw yet.
    expect(drawn.auctionSquadsImageFile).not.toHaveBeenCalled();

    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    fireEvent.click(await item("Auction report"));
    fireEvent.click(await item("Squads image"));
    expect(opened).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(sharing.shareImage).not.toHaveBeenCalled();
  });

  it("offers the image and the report once someone has been placed", async () => {
    open(placed);
    expect(await item("Squads image")).not.toHaveAttribute("aria-disabled");
    expect(await item("Auction report")).not.toHaveAttribute("aria-disabled");
  });

  it("downloads the squads and every player as spreadsheets", async () => {
    open({
      ...placed,
      pool: {
        id: "t1",
        players: [
          {
            id: "p1",
            name: "Asha Rao",
            username: null,
            avatar_url: null,
            role: null,
            batting_hand: null,
            bowling_style: null,
            category_id: null,
            base_price: null,
            stats: null,
          },
        ],
        version: 1,
        updated_at: null,
      },
    });
    fireEvent.click(await item("Squads spreadsheet"));
    await waitFor(() => expect(sharing.downloadFile).toHaveBeenCalledTimes(1));
    const squads = sharing.downloadFile.mock.calls[0]![0] as File;
    expect(squads.name).toMatch(/ – auction squads \d{4}-\d{2}-\d{2}\.csv$/);
    expect(squads.type).toMatch(/^text\/csv/);
    expect(await squads.text()).toMatch(/^\uFEFF?Team,Player,/);

    // The menu closes on a choice: open it again.
    fireEvent.pointerDown(screen.getByRole("button", { name: "Share" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await item("All players spreadsheet"));
    await waitFor(() => expect(sharing.downloadFile).toHaveBeenCalledTimes(2));
    const players = sharing.downloadFile.mock.calls[1]![0] as File;
    expect(players.name).toMatch(/ – auction players /);
  });

  it("offers the squads spreadsheet only once someone has been placed", async () => {
    open(nobody);
    expect(await item("Squads spreadsheet")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("starts the image when it opens, ready for the tap", async () => {
    open(placed);
    await waitFor(() =>
      expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(1),
    );
    expect(drawn.auctionSquadsImageFile.mock.calls[0]![1]).toBe(url);
  });

  it("shares the squads image with the board's link", async () => {
    open(placed);
    fireEvent.click(await item("Squads image"));
    await waitFor(() =>
      expect(sharing.shareImage).toHaveBeenCalledWith(
        file,
        `Winter Cup: auction squads\n${url}`,
      ),
    );
    // Drawn once: the image started on opening is the one sent.
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Squads image downloaded"),
    );
  });

  it("shares the board's link through the share sheet where there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator("share", share);
    open(nobody);
    fireEvent.click(await item("Share the board link"));
    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({ title: "Winter Cup auction", url }),
    );
  });

  it("copies the board's link otherwise, and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    open(nobody);
    fireEvent.click(await item("Share the board link"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Link copied"),
    );
  });

  it("opens the report in a window of its own", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue({} as Window);
    open(placed);
    fireEvent.click(await item("Auction report"));
    expect(opened.mock.calls[0]?.[0]).toBe("/tournaments/t1/auction/report");
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the report in this tab when the browser blocks the window", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    open(placed);
    fireEvent.click(await item("Auction report"));
    expect(push).toHaveBeenCalledWith("/tournaments/t1/auction/report");
  });
});
