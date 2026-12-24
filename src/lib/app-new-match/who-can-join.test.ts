import { describe, expect, it } from "vitest";
import { whoCanJoin, withAdded, type Person } from "../../../mobile/src/new-match/who-can-join";
import type { MyPlayer } from "~/lib/my-players";
import type { FoundPlayer } from "~/lib/player-search";

const regular = (id: string, name: string, teams = 5): MyPlayer => ({ id, name, username: null, teams, latest: ["Lions"] });
const regulars = [regular("1", "Asha Rao"), regular("2", "Ravi Das"), regular("3", "John Paul", 1)];
const teammates: FoundPlayer[] = [{ id: "1", name: "Asha Rao", teams: ["Lions"] }, { id: "4", name: "Ashok Roy", teams: ["Tigers"] }];
const found: FoundPlayer[] = [{ id: "4", name: "Ashok Roy", username: "ashok" }, { id: "5", name: "Asha Nair", username: "asha", matches: 12 }];
const ticked: Person[] = [{ id: "5", name: "Asha Nair", note: "@asha · 12 matches" }, { id: "2", name: "Ravi Das", note: "In 5 of your teams" }];
const team = { id: "t1", name: "Lions", player_count: 1, player_ids: ["3"], players: [{ id: "3", name: "John Paul" }] };

const who = (typed: string, more: Partial<Parameters<typeof whoCanJoin>[0]> = {}) =>
  whoCanJoin({ typed, regulars, teammates, found: typed ? found : [], ticked: [], team, ...more }).map((p) => p.id);

describe("who can still join a side", () => {
  it("is everybody you play with who is not in it", () => {
    expect(who("")).toEqual(["1", "2"]);
  });

  it("keeps those ticked by name in sight, and the regulars in their places", () => {
    expect(who("", { ticked })).toEqual(["5", "1", "2"]);
  });

  it("is all who fit what is typed, your own people first, each once", () => {
    expect(who("Ash")).toEqual(["1", "4", "5"]);
    const notes = whoCanJoin({ typed: "Ash", regulars, teammates, found, ticked: [], team }).map((p) => p.note);
    expect(notes).toEqual(["In 5 of your teams", "Plays for Tigers", "@asha · 12 matches"]);
  });

  it("does not offer the other side's own unless they are asked for by name", () => {
    const other = { id: "t2", name: "Tigers", player_ids: ["1", "4"] };
    expect(who("", { other })).toEqual(["2"]);
    expect(who("Ash", { other })).toEqual(["1", "4", "5"]);
  });
});

describe("a team with those just added", () => {
  it("counts each once, also when the teams were read again since", () => {
    const more = withAdded(team, [{ id: "1", name: "Asha Rao" }, { id: "3", name: "John Paul" }]);
    expect(more).toMatchObject({ player_count: 2, player_ids: ["3", "1"] });
    expect(more.players?.map((p) => p.name)).toEqual(["John Paul", "Asha Rao"]);
    expect(withAdded(more, [{ id: "1", name: "Asha Rao" }])).toBe(more);
    expect(withAdded({ id: "t3", name: "New", player_count: 0 }, [{ id: "1", name: "Asha Rao" }]).player_count).toBe(1);
  });
});
