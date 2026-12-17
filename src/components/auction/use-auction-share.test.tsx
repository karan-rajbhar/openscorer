import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionData, Sale } from "~/lib/auction/types";

const drawn = vi.hoisted(() => ({ auctionSquadsImageFile: vi.fn() }));
vi.mock("./squads-share-image", () => drawn);

const sharing = vi.hoisted(() => ({ shareImage: vi.fn() }));
vi.mock("~/lib/share-match", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/share-match")>()),
  shareImage: sharing.shareImage,
}));

const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));

import { auctionBoardUrl, useAuctionShare } from "./use-auction-share";

const at = "2026-12-16T10:00:00.000Z";
const url = `${window.location.origin}/tournaments/t1/auction`;
const file = new File(["png"], "winter-cup-squads.png", { type: "image/png" });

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
      id: "t1",
      tournament_id: "t1",
      name: "Winter Cup (as set up)",
      status: "live",
      rules: defaultRules(),
      teams: [
        {
          id: "a",
          name: "Lions",
          short_name: "LIO",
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

const placed = dataOf([sale("p1", "Zoya", 1_200)]);

function setNavigator(key: "share" | "clipboard", value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true });
}

const hook = (data: AuctionData) =>
  renderHook(
    (props: AuctionData) => useAuctionShare("t1", "Winter Cup", props),
    {
      initialProps: data,
    },
  );

describe("useAuctionShare", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    drawn.auctionSquadsImageFile.mockResolvedValue(file);
    sharing.shareImage.mockResolvedValue("shared");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    setNavigator("share", undefined);
    setNavigator("clipboard", undefined);
  });

  it("links to the auction's board", () => {
    expect(auctionBoardUrl("t1")).toBe(url);
  });

  it("has nothing to share until someone is placed in a team", async () => {
    const { result } = hook(dataOf([]));
    expect(result.current.ready).toBe(false);
    act(() => result.current.prepare());
    await act(() => result.current.share());
    expect(drawn.auctionSquadsImageFile).not.toHaveBeenCalled();
    expect(sharing.shareImage).not.toHaveBeenCalled();

    const none = hook({ auction: null, pool: null, results: null, live: null });
    expect(none.result.current.ready).toBe(false);
  });

  it("draws the squads ahead, under the tournament's name, with the board's link", async () => {
    const { result } = hook(placed);
    expect(result.current.ready).toBe(true);
    await act(async () => result.current.prepare());
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(1);
    const [model, link] = drawn.auctionSquadsImageFile.mock.calls[0]!;
    expect(link).toBe(url);
    expect(model).toMatchObject({
      name: "Winter Cup",
      style: { unit: "points" },
      teams: [
        {
          name: "Lions",
          short: "LIO",
          players: [{ name: "Zoya", price: 1_200 }],
          spent: 1_200,
        },
      ],
    });
  });

  it("keeps the image until the squads change", async () => {
    const { result, rerender } = hook(placed);
    await act(async () => result.current.prepare());
    await act(async () => result.current.prepare());
    await act(() => result.current.share());
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(1);

    // The same squads in new documents (a bid elsewhere): still the image.
    rerender(dataOf([sale("p1", "Zoya", 1_200)]));
    await act(async () => result.current.prepare());
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(1);

    rerender(dataOf([sale("p1", "Zoya", 1_200), sale("p2", "Asha", 900)]));
    await act(async () => result.current.prepare());
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(2);
  });

  it("shares the image with the link in the message", async () => {
    const { result } = hook(placed);
    await act(() => result.current.share());
    expect(sharing.shareImage).toHaveBeenCalledWith(
      file,
      `Winter Cup: auction squads\n${url}`,
    );
    expect(toast).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it("says so when the image was downloaded instead", async () => {
    sharing.shareImage.mockResolvedValue("downloaded");
    const { result } = hook(placed);
    await act(() => result.current.share());
    expect(toast.success).toHaveBeenCalledWith("Squads image downloaded");
  });

  it("offers one more tap when the image took too long for the share sheet", async () => {
    sharing.shareImage.mockResolvedValueOnce("expired");
    const { result } = hook(placed);
    await act(() => result.current.share());
    expect(toast).toHaveBeenCalledWith(
      "The image is ready to share",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Share" }),
      }),
    );
    const { action } = toast.mock.calls[0]![1] as {
      action: { onClick: () => void };
    };
    action.onClick();
    expect(sharing.shareImage).toHaveBeenCalledTimes(2);
    expect(sharing.shareImage).toHaveBeenLastCalledWith(
      file,
      `Winter Cup: auction squads\n${url}`,
    );
  });

  it("sends the link alone when the image cannot be drawn, and draws again next time", async () => {
    drawn.auctionSquadsImageFile.mockRejectedValueOnce(new Error("no canvas"));
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator("share", share);
    const { result } = hook(placed);
    await act(() => result.current.share());
    expect(share).toHaveBeenCalledWith({
      text: `Winter Cup: auction squads\n${url}`,
    });
    expect(sharing.shareImage).not.toHaveBeenCalled();

    await act(() => result.current.share());
    expect(drawn.auctionSquadsImageFile).toHaveBeenCalledTimes(2);
    expect(sharing.shareImage).toHaveBeenCalledTimes(1);
  });

  it("copies the link when there is no share sheet either, and says only what happened", async () => {
    drawn.auctionSquadsImageFile.mockRejectedValue(new Error("no canvas"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { result } = hook(placed);
    await act(() => result.current.share());
    expect(writeText).toHaveBeenCalledWith(
      `Winter Cup: auction squads\n${url}`,
    );
    expect(toast.success).toHaveBeenCalledWith("Link copied");

    setNavigator("clipboard", undefined);
    await act(() => result.current.share());
    expect(toast.error).toHaveBeenCalledWith(
      "Could not share the image or copy the link",
    );
  });

  it("falls back to the auction's own name when the tournament's is blank", async () => {
    const { result } = renderHook(() => useAuctionShare("t1", " ", placed));
    await act(async () => result.current.prepare());
    expect(drawn.auctionSquadsImageFile.mock.calls[0]![0]).toMatchObject({
      name: "Winter Cup (as set up)",
    });
  });
});
