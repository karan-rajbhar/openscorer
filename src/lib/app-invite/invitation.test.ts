import { describe, expect, it } from "vitest";
import { invitationSaid } from "../../../mobile/src/invite/invitation";

const RAVI = "ravi@example.com";

describe("a page of the app that was opened by an invitation", () => {
  it("says signed out what it is for, and which account to sign in with", () => {
    expect(invitationSaid("match", RAVI, null)).toEqual({ title: "You are invited to score this match", note: "Sign in with ravi@example.com.", action: "Sign in" });
    expect(invitationSaid("club", RAVI, null)).toEqual({ title: "You are invited to join this club", note: "Sign in with ravi@example.com.", action: "Sign in" });
    expect(invitationSaid("auction", RAVI, null)).toEqual({ title: "You are invited to bid in this auction", note: "Sign in with ravi@example.com.", action: "Sign in" });
    expect(invitationSaid("tournament", RAVI, null)).toEqual({ title: "You are invited to score this tournament", note: "Sign in with ravi@example.com.", action: "Sign in" });
    expect(invitationSaid("team", RAVI, null)).toEqual({ title: "You were added to this team", note: "Sign in with ravi@example.com, and your matches here become yours.", action: "Sign in" });
  });

  it("says to somebody else whom it is for, and who they are here", () => {
    expect(invitationSaid("club", RAVI, "noor@example.com")).toEqual({ title: "This invitation is for ravi@example.com", note: "You are signed in as noor@example.com.", action: "Use another account" });
  });
});
