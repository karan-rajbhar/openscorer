import type { ClaimState, ClaimToAnswer, MyClaim, NamedPlayer } from "~/lib/claims/types";

/** People and teams that do not exist, for the tests of "This is me" in the app. */

const JUNIORS = { id: "t1", name: "Lakeside Juniors" };

export const player = (more: Partial<NamedPlayer> = {}): NamedPlayer => ({
  id: "p1", name: "nils", photo: null, teams: [JUNIORS], moreTeams: 0, matches: 12, runs: 154, wickets: 6, lastPlayed: "2026-12-12T09:00:00.000Z", ...more,
});

export const claim = (state: ClaimState = "asked", more: Partial<MyClaim> = {}): MyClaim => ({
  id: "c1", player: player(), state, moved: state === "done" ? 12 : 0, askedAt: "2026-12-20T09:00:00.000Z",
  waitingFor: state === "asked" ? [{ team: JUNIORS, people: ["Ravi", "Asha"] }] : [], ...more,
});

export const toAnswer = (more: Partial<ClaimToAnswer> = {}): ClaimToAnswer => ({
  id: "c1", who: { id: "u1", name: "Nils Holm", username: null, photo: null, matches: 0 }, player: player(), teams: [JUNIORS], askedAt: "2026-12-20T09:00:00.000Z", ...more,
});
