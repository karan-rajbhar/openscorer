import { describe, expect, it } from "vitest";
import { auctionData, team } from "./__fixtures__/auction";
import { saleImageModel, saleShareText, wrapName } from "./sale-share-layout";

const { auction } = auctionData({
  teams: [
    { ...team("ta", "Lions"), primary_color: "#f5c518" },
    team("tb", "Tigers"),
  ],
  rules: {
    categories: [
      { id: "m", name: "Marquee", base_price: 500, max_per_team: 1 },
    ],
  },
});
const sold = {
  seq: 3,
  player_id: "p1",
  name: "Asha Rao",
  outcome: "sold" as const,
  team_id: "ta",
  price: 1_200,
  at: "2026-12-17T10:00:00.000Z",
};

describe("a sale as a picture", () => {
  it("says who went where for what, in the buying team's colour", () => {
    const model = saleImageModel(auction!, sold, {
      role: "all_rounder",
      category_id: "m",
    });
    expect(model).toMatchObject({
      player: "Asha Rao",
      detail: "All-rounder · Marquee",
      team: "Lions",
      colour: "#f5c518",
      price: "1,200 pts",
    });
    // Dark words on a light colour.
    expect(model!.ink).not.toBe("#ffffff");
    expect(saleShareText(model!, "https://x.test/a")).toBe(
      "Asha Rao sold to Lions for 1,200 pts\nhttps://x.test/a",
    );
  });

  it("uses the app's navy for a team without a colour", () => {
    const model = saleImageModel(auction!, { ...sold, team_id: "tb" }, null);
    expect(model).toMatchObject({ colour: "#242267", detail: null });
  });

  it("has nothing to show for a player nobody bought", () => {
    expect(
      saleImageModel(
        auction!,
        { ...sold, outcome: "unsold", team_id: null, price: null },
        null,
      ),
    ).toBeNull();
    expect(saleImageModel(auction!, null, null)).toBeNull();
  });
});

describe("a long name on the picture", () => {
  // Ten units a letter.
  const measure = (t: string) => t.length * 10;

  it("breaks between words over two lines at most", () => {
    expect(wrapName("Asha Rao", 200, measure)).toEqual(["Asha Rao"]);
    expect(
      wrapName("Thiruvenkatachari Balasubramaniam Iyengar", 200, measure),
    ).toEqual(["Thiruvenkatachari", "Balasubramaniam Iye…"]);
  });
});
