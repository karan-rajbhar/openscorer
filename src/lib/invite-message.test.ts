import { describe, expect, it } from "vitest";
import {
  clubInviteMessage,
  inviteMessage,
  ownerInviteMessage,
  scoringLinkMessage,
  streamerInviteMessage,
  tournamentScorerMessage,
} from "./invite-message";

describe("inviteMessage", () => {
  it("names the match a scorer is invited to: title, day, time and ground", () => {
    const text = inviteMessage("Asha", "ravi@example.com", {
      id: "m1",
      title: "Lions vs Tigers",
      scheduled_at: new Date(2026, 10, 22, 10, 0).toISOString(),
      venue: "East ground",
    });
    const [first, second, third] = text.split("\n");
    expect(first).toBe("Asha invited you to help score Lions vs Tigers on OpenScorer");
    // The year shows only outside the current one.
    expect(second).toMatch(/^Sun 22 Nov( 2026)?, 10:00 · East ground$/);
    // The page itself: with the app on their phone it opens there.
    expect(third).toMatch(/^Open https?:\/\/[^/]+\/matches\/m1\/score\?invite=ravi@example\.com and sign in with Google using ravi@example\.com\.$/);
  });

  it("leads to the club, or with nothing to open to the sign-in page", () => {
    expect(clubInviteMessage("Asha", "ravi@example.com", { id: "c1", name: "Riverside CC" })).toContain("/clubs/c1?invite=ravi@example.com and");
    expect(inviteMessage("Asha", "ravi@example.com")).toContain("/auth/login?invite=ravi@example.com and");
  });

  it("keeps the short message when only the match id is known", () => {
    expect(inviteMessage(undefined, "a@b.co", "m1").split("\n")[0]).toBe(
      "Someone invited you to help score a match on OpenScorer",
    );
  });
});

describe("ownerInviteMessage", () => {
  it("names the team and the auction, and the email to sign in with", () => {
    const [first, second] = ownerInviteMessage(
      "Asha",
      "ravi@example.com",
      "Lions",
      { id: "t1", name: "Summer League" },
    ).split("\n");
    expect(first).toBe(
      "Asha invited you to bid for Lions in the Summer League auction on OpenScorer",
    );
    expect(second).toMatch(
      /^Open https?:\/\/[^/]+\/tournaments\/t1\/auction\?invite=ravi@example\.com and sign in with Google using ravi@example\.com\.$/,
    );
  });
});

it("tournamentScorerMessage names the tournament and leads to its page, which the site and the app have", () => {
  const [first, second] = tournamentScorerMessage("Asha", "ravi@example.com", { id: "t1", name: "Kettle Cup" }).split("\n");
  expect(first).toBe("Asha asks you to score Kettle Cup on OpenScorer");
  expect(second).toMatch(/^Open https?:\/\/[^/]+\/tournaments\/t1\?invite=ravi@example\.com and sign in with Google using ravi@example\.com\.$/);
});

it("streamerInviteMessage leads to the match's stream page, which the site and the app have", () => {
  const [first, second] = streamerInviteMessage("Asha", "ravi@example.com", "m1").split("\n");
  expect(first).toBe("Asha invited you to run the graphics for a match's live stream on OpenScorer");
  expect(second).toMatch(/\/matches\/m1\/stream\?invite=ravi@example\.com and sign in with Google using ravi@example\.com\.$/);
});

describe("scoringLinkMessage", () => {
  it("says which match the link scores, when and where", () => {
    const text = scoringLinkMessage({
      id: "m1",
      title: "Lions vs Tigers",
      scheduled_at: new Date(2026, 10, 22, 10, 0).toISOString(),
      venue: "East ground",
    });
    const [first, second, third] = text.split("\n");
    expect(first).toBe("Score Lions vs Tigers on OpenScorer");
    expect(second).toMatch(/^Sun 22 Nov( 2026)?, 10:00 · East ground$/);
    expect(third).toMatch(/^https?:\/\/.+\/matches\/m1\/score$/);
  });

  it("does without a title, a day or a ground", () => {
    expect(scoringLinkMessage({ id: "m1" }).split("\n")).toEqual([
      "Score this match on OpenScorer",
      expect.stringMatching(/\/matches\/m1\/score$/),
    ]);
  });
});
