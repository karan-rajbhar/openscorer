import { describe, expect, it } from "vitest";
import { auctionUrl, bigScreenUrl, partUrl } from "../../../mobile/src/auction/links";
import { SITE_URL } from "../../../mobile/src/bridge/env";

describe("the auction on the website", () => {
  it("is its board, and the screen for the hall", () => {
    expect(auctionUrl("cup")).toBe(`${SITE_URL}/tournaments/cup/auction`);
    expect(bigScreenUrl("cup")).toBe(`${SITE_URL}/overlay/auction/cup?bg=night`);
  });

  it("is opened by the sign-in page, with the account of the app and the way on, whole", () => {
    const link = new URL(partUrl("cup", "players", "asha+league@example.com"));
    expect(link.origin + link.pathname).toBe(`${SITE_URL}/auth/login`);
    expect([...link.searchParams]).toEqual([["invite", "asha+league@example.com"], ["next", "/tournaments/cup?tab=auction&part=players"]]);
    // Where none is set up yet there are no parts.
    expect(new URL(partUrl("cup", undefined, "asha@example.com")).searchParams.get("next")).toBe("/tournaments/cup?tab=auction");
  });

  it("names a team's owners beside the team", () => {
    expect(partUrl("cup", "owners")).toBe(partUrl("cup", "teams"));
  });

  it("is opened as it is for who is not signed in", () => {
    expect(partUrl("cup", "rules")).toBe(`${SITE_URL}/tournaments/cup?tab=auction&part=rules`);
    expect(partUrl("cup", "rules", null)).toBe(partUrl("cup", "rules"));
  });
});
