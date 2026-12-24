import type {
  ClaimToAnswer,
  MyClaim,
  NamedPlayer,
} from "~/lib/claims/types";

/** Made-up players, for `/design` and the tests. */

export const juniors = { id: "t1", name: "Lakeside Juniors" };
export const owls = { id: "t2", name: "Mill Owls" };

export const nils: NamedPlayer = {
  id: "p1",
  name: "nils",
  photo: null,
  teams: [juniors],
  moreTeams: 0,
  matches: 12,
  runs: 154,
  wickets: 6,
  lastPlayed: "2026-12-13",
};

/** Nils again, as another scorer wrote it. */
export const nilsH: NamedPlayer = {
  ...nils,
  id: "p2",
  name: "Nils H",
  teams: [owls],
  matches: 1,
  runs: 0,
  wickets: 0,
  lastPlayed: "2026-11-02",
};

export const myClaim = (more: Partial<MyClaim> = {}): MyClaim => ({
  id: "c1",
  player: nils,
  state: "asked",
  moved: 0,
  askedAt: "2026-12-20T10:00:00.000Z",
  waitingFor: [{ team: juniors, people: ["Ravi", "Asha"] }],
  ...more,
});

export const toAnswer: ClaimToAnswer = {
  id: "c1",
  who: {
    id: "u1",
    name: "Nils Holm",
    username: "nilsholm",
    photo: null,
    matches: 0,
  },
  player: nils,
  teams: [juniors],
  askedAt: "2026-12-20T10:00:00.000Z",
};
