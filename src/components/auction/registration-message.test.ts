import { describe, expect, it } from "vitest";
import {
  auctionRegistrationMessage,
  auctionRegistrationPath,
  registrationDetailLine,
} from "./registration-message";

describe("auctionRegistrationPath", () => {
  it("is the public form under the tournament", () => {
    expect(auctionRegistrationPath("t-1")).toBe(
      "/tournaments/t-1/auction/register",
    );
  });
});

describe("auctionRegistrationMessage", () => {
  const link = "https://openscorer.example/tournaments/t-1/auction/register";

  it("names the tournament and carries the link", () => {
    const message = auctionRegistrationMessage("Sunday League", link);
    expect(message).toContain("Sunday League");
    expect(message).toContain(link);
    // The link stands alone, so a chat app makes all of it a link.
    expect(message).toMatch(new RegExp(`${link}(\\n|$)`));
  });

  it("is plain: no exclamation marks, and says no sign-in is needed", () => {
    const message = auctionRegistrationMessage("Sunday League", link);
    expect(message).not.toContain("!");
    expect(message).toMatch(/no sign-in needed/i);
  });

  it("still reads as a sentence without a name", () => {
    expect(auctionRegistrationMessage("  ", link)).toContain(
      "Player auction for our tournament",
    );
  });
});

describe("registrationDetailLine", () => {
  it("joins what the player chose, role first", () => {
    expect(
      registrationDetailLine({
        role: "bowler",
        batting_hand: "left",
        bowling_style: "left_arm_orthodox",
      }),
    ).toBe("Bowler · Left-hand bat · Left-arm orthodox");
  });

  it("leaves out what they were not sure of", () => {
    expect(
      registrationDetailLine({
        role: null,
        batting_hand: "right",
        bowling_style: null,
      }),
    ).toBe("Right-hand bat");
    expect(
      registrationDetailLine({
        role: null,
        batting_hand: null,
        bowling_style: null,
      }),
    ).toBe("");
  });
});
