import { describe, expect, it } from "vitest";
import { auctionUrl, bigScreenUrl, PARTS, partPath } from "../../../mobile/src/auction/links";
import { SITE_URL } from "../../../mobile/src/bridge/env";

describe("the auction on the website", () => {
  it("is its board, and the screen for the hall", () => {
    expect(auctionUrl("cup")).toBe(`${SITE_URL}/tournaments/cup/auction`);
    expect(bigScreenUrl("cup")).toBe(`${SITE_URL}/overlay/auction/cup?bg=night`);
  });
});

describe("the parts of its set-up", () => {
  it("are pages of the app, never the website", () => {
    for (const part of PARTS) expect(partPath("cup", part)).toBe(`/tournaments/cup/auction/${part}`);
  });

  it("names a team's owners beside the team", () => {
    expect(partPath("cup", "owners")).toBe(partPath("cup", "teams"));
  });
});
