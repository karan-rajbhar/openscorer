import { describe, expect, it } from "vitest";
import { landingOf } from "../../../mobile/src/links/where";
import type { ClaimToAnswer, MyClaim, NamedPlayer } from "./types";
import { addMeLine, addMeText, answerPath, answeredLine, becomesTheirs, becomesYours, claimLine, groupText, isItThem, linkText, playedTogether, playerLine, reminderText, runsToo, saidNoLine, sidePath, waitingLine } from "./words";

const juniors = { id: "t1", name: "Lakeside Juniors" };
const player = (more: Partial<NamedPlayer> = {}): NamedPlayer => ({
  id: "p1", name: "nils", photo: null, teams: [juniors], moreTeams: 0, matches: 12, runs: 154, wickets: 6, lastPlayed: null, ...more,
});
const nobody = { matches: 0, runs: 0, wickets: 0 };
const claim = (waitingFor: MyClaim["waitingFor"], more: Partial<MyClaim> = {}): MyClaim => ({ id: "c", player: player(), state: "asked", moved: 0, askedAt: "", waitingFor, ...more });

describe("this is me, in words", () => {
  it("says what a player has done, without what is nought", () => {
    expect(playerLine(player())).toBe("Lakeside Juniors · 12 matches, 154 runs, 6 wickets");
    expect(playerLine(player({ moreTeams: 1, matches: 1, runs: 1, wickets: 0 }))).toBe("Lakeside Juniors and 1 more · 1 match, 1 run");
    expect(playerLine(player({ teams: [], ...nobody }))).toBe("No matches yet");
  });

  it("says what becomes whose", () => {
    expect(becomesYours(player())).toBe("12 matches, 154 runs and 6 wickets become yours, and so does the place in the squad.");
    expect(becomesYours(player(nobody))).toBe("The place in the squad becomes yours.");
    expect(becomesTheirs(player({ wickets: 0 }), "Nils Holm")).toBe("12 matches and 154 runs of nils become Nils Holm's. This cannot be undone.");
    expect(playedTogether("nils", 1)).toBe("You and nils both played in one match, so that is someone else.");
  });

  it("says which teams go along with a player who runs them", () => {
    const leading = (...leads: string[]) => player({ leads });
    expect(runsToo(player(), "Nils Holm")).toBeNull();
    expect(runsToo(leading("Lakeside Juniors"), "Nils Holm")).toBe("Nils Holm will run Lakeside Juniors too.");
    expect(runsToo(leading("Lakeside Juniors", "Mill Owls"), "Whoever opens it")).toBe("Whoever opens it will run Lakeside Juniors and Mill Owls too.");
    expect(runsToo(leading("Lakeside Juniors", "Mill Owls", "Hilltop", "Harbour"), "Nils Holm")).toBe("Nils Holm will run Lakeside Juniors and 3 more too.");
    expect(becomesTheirs(leading("Lakeside Juniors"), "Nils Holm")).toBe(
      "12 matches, 154 runs and 6 wickets of nils become Nils Holm's. Nils Holm will run Lakeside Juniors too. This cannot be undone.",
    );
  });

  it("names who has to say yes, and asks them", () => {
    const two = claim([{ team: juniors, people: ["Ravi", "Asha", "Ola"] }, { team: { id: "t2", name: "Mill Owls" }, people: [] }]);
    expect(waitingLine(two)).toBe("Ravi or Asha for Lakeside Juniors and someone who runs Mill Owls");
    expect(reminderText(claim([{ team: juniors, people: [] }]), "https://site")).toBe("I am nils in Lakeside Juniors on OpenScorer. Please say yes, so that my matches count for me.\nhttps://site/teams/t1?tab=squad&yes=1");
    // On the page of the first the second captain has nothing to answer.
    expect(reminderText(two, "https://site")).toBe(
      "I am nils in Lakeside Juniors and Mill Owls on OpenScorer. Please say yes, so that my matches count for me.\nLakeside Juniors: https://site/teams/t1?tab=squad&yes=1\nMill Owls: https://site/teams/t2?tab=squad&yes=1",
    );
  });

  it("names each person once, and has a link for each different group of them", () => {
    const days = Array.from({ length: 12 }, (_, i) => ({ id: `d${i + 1}`, name: `Sunday Side ${i + 1}` }));
    const scorer = days.map((team) => ({ team, people: ["Ravi Shinde"] }));
    expect(waitingLine(claim(scorer))).toBe("Ravi Shinde for Sunday Side 1 and 11 more");
    expect(reminderText(claim(scorer), "https://site")).toBe(
      "I am nils in Sunday Side 1 and 11 more on OpenScorer. Please say yes, so that my matches count for me.\nhttps://site/teams/d1?tab=squad&yes=1",
    );

    // Two captains, and Ravi, who can say yes for all three teams at once.
    const club = claim([
      { team: days[0]!, people: ["Asha", "Ravi"] },
      { team: juniors, people: ["Meena", "Ravi"] },
      { team: days[1]!, people: ["Ravi", "Asha"] },
    ]);
    expect(waitingLine(club)).toBe("Ravi for Sunday Side 1 and 2 more");
    expect(reminderText(club, "https://site")).toBe(
      "I am nils in Sunday Side 1 and 2 more on OpenScorer. Please say yes, so that my matches count for me.\nSunday Side 1 and Sunday Side 2: https://site/teams/d1?tab=squad&yes=1\nLakeside Juniors: https://site/teams/t1?tab=squad&yes=1",
    );

    // Only two are named, but the third of each group has to find the question too.
    const third = claim([
      { team: days[0]!, people: ["Asha", "Ravi", "Ola"] },
      { team: days[1]!, people: ["Asha", "Ravi", "Meena"] },
      { team: juniors, people: ["Ola", "Lena"] },
    ]);
    expect(waitingLine(third)).toBe("Asha or Ravi for Sunday Side 1 and Sunday Side 2 and Ola or Lena for Lakeside Juniors");
    expect(reminderText(third, "https://site").match(/https:\S+/g)).toHaveLength(3);

    // Nobody to name is not one and the same person.
    expect(waitingLine(claim(days.slice(0, 2).map((team) => ({ team, people: [] }))))).toBe(
      "someone who runs Sunday Side 1 and someone who runs Sunday Side 2",
    );
  });

  it("reminds with a link that the app opens on the same page", () => {
    expect(landingOf(`https://openscorer.in${answerPath(juniors)}`)).toEqual({ page: answerPath(juniors), site: null });
    // A tournament has no squad: whoever organises it is asked at Home.
    const cup = { id: "cup", name: "Summer Cup", cup: true as const };
    expect(landingOf(`https://openscorer.in${answerPath(cup)}`)).toEqual({ page: "/", site: null });
    expect([sidePath(juniors), sidePath(cup)]).toEqual([`/teams/${juniors.id}`, "/tournaments/cup"]);
  });

  it("says of one match that it is, not are", () => {
    const one = player({ matches: 1, runs: 0, wickets: 0 });
    expect(becomesYours(one)).toBe("1 match becomes yours, and so does the place in the squad.");
    expect(becomesTheirs(one, "Nils Holm")).toBe("1 match of nils becomes Nils Holm's. This cannot be undone.");
    expect(linkText(one, "https://site/join/x")).toContain("nils, your 1 match for Lakeside Juniors is on OpenScorer. Open this and sign in with Google, and it is yours:");
    expect(claimLine(claim([], { player: one, state: "done" }))).toBe("1 match is yours now.");
  });

  it("says how it stands, for the one who asked", () => {
    const stands = (state: MyClaim["state"], more: Partial<MyClaim> = {}) =>
      claimLine(claim([{ team: juniors, people: ["Ravi"] }], { state, ...more }));
    expect(stands("asked")).toBe("Waiting for Ravi for Lakeside Juniors to say yes.");
    expect(claimLine(claim([]))).toBe("Waiting for whoever runs the team to say yes.");
    expect(stands("waits")).toBe("Lakeside Juniors is playing now. It all becomes yours once that match is over.");
    expect(stands("moving", { moved: 5 })).toBe("5 of 12 matches are yours so far.");
    expect(stands("done")).toBe("12 matches, 154 runs and 6 wickets are yours now.");
    expect(stands("done", { player: player(nobody) })).toBe("The place in the squad is yours now.");
    expect(stands("refused")).toBe("They say nils is someone else.");
  });

  it("asks whoever runs the team, and says what came of the answer", () => {
    const asked: ClaimToAnswer = { id: "c", who: { id: "u1", name: "Nils Holm", username: null, photo: null, matches: 0 }, player: player(), teams: [juniors], askedAt: "" };
    expect(isItThem("Nils Holm", asked.player)).toBe("Is Nils Holm your nils?");
    expect(answeredLine(asked, "done")).toBe("nils is Nils Holm now.");
    expect(answeredLine(asked, "waits")).toBe("Lakeside Juniors is playing now. It all goes to Nils Holm once that match is over.");
    expect(answeredLine(asked, "moving")).toBe("The matches of nils are going to Nils Holm.");
    expect(answeredLine(asked, "asked")).toBe("You said yes. nils is in other teams too, and they have to say yes as well.");
    expect(answeredLine(asked, "refused")).toBe("You said nils is someone else.");
    expect(saidNoLine(asked)).toBeNull();
    expect(saidNoLine({ ...asked, saidNo: { by: null } })).toBe("You said no before.");
    expect(saidNoLine({ ...asked, saidNo: { by: "Asha More" } })).toBe("Asha More said no before.");
  });

  it("writes the messages with the links", () => {
    expect(linkText(player({ wickets: 0 }), "https://site/join/x")).toBe("nils, your 12 matches and 154 runs for Lakeside Juniors are on OpenScorer. Open this and sign in with Google, and they are yours:\nhttps://site/join/x");
    expect(linkText(player(nobody), "https://site/join/x")).toContain("nils, your place in Lakeside Juniors is on OpenScorer. Open this and sign in with Google, and it is yours:");
    expect(groupText(juniors, "https://site")).toMatch(/\nhttps:\/\/site\/teams\/t1\?tab=squad&me=1$/);
  });

  it("helps who is none of them into the squad with the account they have", () => {
    expect(addMeLine(juniors, "Nils Holm")).toBe("Ask whoever runs Lakeside Juniors to add you. They find you as Nils Holm.");
    expect(addMeText(juniors, "Nils Holm", "https://site")).toBe(
      "Please add me to Lakeside Juniors on OpenScorer. You find me there as Nils Holm.\nhttps://site/teams/t1?tab=squad",
    );
  });
});
