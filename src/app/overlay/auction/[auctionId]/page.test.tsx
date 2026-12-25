import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getById = vi.fn();
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => ({ getById }),
}));

const drawn: Array<Record<string, unknown>> = [];
vi.mock("./auction-overlay-client", () => ({
  AuctionOverlayClient: (props: Record<string, unknown>) => {
    drawn.push(props);
    return <div data-testid="auction-screen" />;
  },
}));

import type { AuctionData } from "~/lib/auction/types";
import AuctionOverlayPage, { dynamic, metadata } from "./page";

async function open(
  auctionId: string,
  query: Record<string, string | string[]> = {},
) {
  const view = render(
    await AuctionOverlayPage({
      params: Promise.resolve({ auctionId }),
      searchParams: Promise.resolve(query),
    }),
  );
  return { ...view, props: drawn[drawn.length - 1] };
}

const sponsor = (id: string, name: string, slots: string[]) => ({
  id,
  name,
  logo_url: `https://example.test/${id}.png`,
  slots,
});

beforeEach(() => {
  drawn.length = 0;
  getById.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the auction screen's page", () => {
  it("is rendered per request and kept out of search engines", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata.title).toBe("Auction screen");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("reads the tournament once, for its name and corner sponsors", async () => {
    getById.mockResolvedValue({
      id: "t1",
      name: "Winter Cup",
      sponsors: [
        sponsor("s1", "Corner Co", ["corner"]),
        sponsor("s2", "Break Co", ["break"]),
      ],
    });
    const before = Date.now();
    const { container, props } = await open("t1");
    expect(getById).toHaveBeenCalledTimes(1);
    expect(getById).toHaveBeenCalledWith("tournaments", "t1");
    expect(props).toMatchObject({
      auctionId: "t1",
      title: "Winter Cup",
      sponsors: [
        { id: "s1", name: "Corner Co", logoUrl: "https://example.test/s1.png" },
      ],
      missing: false,
      theme: "standard",
      backdrop: null,
      showSafeZone: false,
      delayMs: 0,
    });
    expect(props!.demo).toBeUndefined();
    expect(props!.serverNow).toBeGreaterThanOrEqual(before);
    // Transparent for OBS, whatever the app's theme.
    expect(container.querySelector("style")).toHaveTextContent(
      "background:transparent!important",
    );
  });

  it("takes the look, the backdrop, the delay and the guides from the link", async () => {
    getById.mockResolvedValue({ id: "t1", name: "Winter Cup" });
    const { props } = await open("t1", {
      theme: "Franchise-Night",
      bg: "night",
      delay: "8",
      safe: "1",
    });
    expect(props).toMatchObject({
      theme: "franchise-night",
      backdrop: "#0c0e1f",
      delayMs: 8_000,
      showSafeZone: true,
      sponsors: [],
    });
    // A parameter given twice counts once.
    expect(
      (
        await open("t1", {
          theme: ["world-event", "summer-bash"],
          delay: ["3", "9"],
        })
      ).props,
    ).toMatchObject({ theme: "world-event", delayMs: 3_000 });
    // An unknown look, or one that is gone, is Standard, never an error.
    for (const theme of ["nope", "light"]) {
      expect((await open("t1", { theme, bg: "nope" })).props).toMatchObject({
        theme: "standard",
        backdrop: null,
      });
    }
  });

  it("says the tournament is missing only when it is, not when the read fails", async () => {
    getById.mockResolvedValue(null);
    expect((await open("gone")).props).toMatchObject({
      title: null,
      sponsors: [],
      missing: true,
    });
    getById.mockRejectedValue(new Error("unavailable"));
    expect((await open("t1")).props).toMatchObject({
      auctionId: "t1",
      title: null,
      sponsors: [],
      missing: false,
    });
  });

  it("draws the demo without reading anything", async () => {
    const { props } = await open("demo", { state: "sold", unit: "points" });
    expect(getById).not.toHaveBeenCalled();
    const demo = props!.demo as AuctionData;
    expect(demo.auction!.rules.unit).toBe("points");
    expect(demo.live!.last).toMatchObject({ outcome: "sold" });
    // Timed from the clock the screen is given.
    expect(Date.parse(demo.live!.last!.at)).toBe(props!.serverNow);
    expect((props!.sponsors as unknown[]).length).toBeGreaterThan(0);

    const fallback = (await open("demo", { state: "nope" })).props!;
    expect((fallback.demo as AuctionData).live!.lot).not.toBeNull();
    expect(getById).not.toHaveBeenCalled();
  });

  it("draws and reads nothing for an id that cannot be a tournament", async () => {
    for (const bad of ["a/b", "x".repeat(129), "has space", "%2e%2e"]) {
      const { queryByTestId, container } = await open(bad);
      expect(queryByTestId("auction-screen")).toBeNull();
      expect(container.querySelector("style")).not.toBeNull();
    }
    expect(getById).not.toHaveBeenCalled();
    expect(drawn).toHaveLength(0);
  });
});
