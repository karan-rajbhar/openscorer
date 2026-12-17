import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const file = new File(["png"], "asha-rao-sold.png", { type: "image/png" });
// The canvas is not jsdom's to draw: the button is what is under test.
const drawn = vi.hoisted(() => ({ saleImageFile: vi.fn() }));
vi.mock("./sale-share-image", () => drawn);
const sharing = vi.hoisted(() => ({
  shareImage: vi.fn(),
  shareMatch: vi.fn(),
}));
vi.mock("~/lib/share-match", () => sharing);
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { auctionData, T } from "./__fixtures__/auction";
import { ShareSale } from "./share-sale";

const { auction } = auctionData();
const sold = {
  seq: 3,
  player_id: "p1",
  name: "Asha Rao",
  outcome: "sold" as const,
  team_id: "ta",
  price: 1_200,
  at: "2026-12-17T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  drawn.saleImageFile.mockResolvedValue(file);
  sharing.shareImage.mockResolvedValue("shared");
});

describe("ShareSale", () => {
  it("shares the sale as a picture, with the line and the board's link", async () => {
    render(
      <ShareSale
        tournamentId={T}
        auction={auction!}
        last={sold}
        player={null}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Share the sale of Asha Rao" }),
    );
    await waitFor(() => expect(sharing.shareImage).toHaveBeenCalled());
    const [sent, text] = sharing.shareImage.mock.calls[0]!;
    expect(sent).toBe(file);
    expect(text).toBe(
      `Asha Rao sold to Lions for 1,200 pts\n${window.location.origin}/tournaments/${T}/auction`,
    );
  });

  it("offers one more tap when the browser let the moment pass", async () => {
    sharing.shareImage.mockResolvedValue("expired");
    render(
      <ShareSale
        tournamentId={T}
        auction={auction!}
        last={sold}
        player={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Share the sale/ }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        "The picture is ready to share",
        expect.anything(),
      ),
    );
  });

  it("is not there for a player who went unsold", () => {
    render(
      <ShareSale
        tournamentId={T}
        auction={auction!}
        last={{ ...sold, outcome: "unsold", team_id: null, price: null }}
        player={null}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
