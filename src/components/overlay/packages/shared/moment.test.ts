import { describe, expect, it } from "vitest";
import type { ActiveEventSting, LiveMatchState } from "../../types";
import { autoGraphics, DEFAULT_AUTO_RULES } from "../../auto-graphics";
import { stingFor, stingKindOf } from "../../stings";
import { galleryMatch } from "../gallery-data";
import { momentOf } from "./moment";

const { state, match } = galleryMatch("live", "photos");
const at = (sting: ActiveEventSting, over: LiveMatchState | null = state) => momentOf({ state: over, match, sting, kind: stingKindOf(sting) });
/** Asked for by the producer. */
const asked = (type: ActiveEventSting["type"], change: Partial<LiveMatchState> = {}) => {
  const now = { ...state, ...change };
  return at(stingFor(type, now, "s"), now);
};
/** Come by itself with a ball. */
function came(events: LiveMatchState["events"], change: Partial<LiveMatchState> = {}) {
  const next = { ...state, ...change, events };
  const card = autoGraphics({ ...state, events: [], last_ball_seq: 1 }, { ...next, last_ball_seq: 2 }, DEFAULT_AUTO_RULES).find((g) => g.kind === "sting");
  return at(card!.sting, next);
}
const EVENT = { value: null, runs: null, balls: null, wickets: null, number: null };

describe("what an event card says", () => {
  it("a six: who hit it, for whom, their innings and how many", () => {
    expect(asked("six", { striker_sixes: 1 })).toMatchObject({
      word: "Six",
      usual: true,
      side: { code: "RIV" },
      person: { name: "Ravi Iyer", side: 1 },
      figure: { value: "34", note: "28 balls" },
      line: [],
      facts: [{ label: "Six", value: 1 }],
    });
    expect(asked("four")).toMatchObject({ word: "Four", facts: [{ label: "Fours", value: 5 }] });
    expect(asked("milestone", { striker_runs: 51, striker_sixes: 2 })).toMatchObject({ word: "Fifty", facts: [{ value: 5 }, { label: "Sixes", value: 2 }] });
    expect(asked("six").person!.photo).toBeTruthy();
  });

  it("a wicket: in the colours of who bowls, the one who is out and how", () => {
    const out = state.last_wicket!;
    const wicket = asked("wicket", { last_ball_is_wicket: true, last_ball_dismissed_player: out.name, last_ball_dismissal_type: out.dismissal_type, last_ball_fielder: "Tom Ashby" });
    expect(wicket).toMatchObject({ word: "Wicket", side: { code: "HAW" }, person: { name: out.name, side: 1 }, figure: { value: String(out.runs), note: `${out.balls} balls` } });
    expect(wicket.line).toEqual(["c Tom Ashby b Ryan Moss", "c Ashby b Moss"]);
  });

  it("the last ball of an innings: the row is at the next one, the ball's own figures stand", () => {
    const next: Partial<LiveMatchState> = {
      innings_number: 2,
      batting_team_name: "Harbour Hawks",
      striker_id: null,
      striker_name: null,
      last_wicket: null,
      last_ball_is_wicket: false,
    };
    const id = match!.team1!.team_players![0]!.user_id;
    const wicket = came([{ ...EVENT, type: "wicket", player_id: id, name: "Leo Fernandes", runs: 1, balls: 1, fours: 0, sixes: 0, out: { dismissal_type: "run_out", bowler_name: null, fielder_name: "Tom Ashby" } }], next);
    expect(wicket).toMatchObject({ side: { code: "HAW" }, person: { name: "Leo Fernandes", side: 1 }, figure: { value: "1", note: "1 ball" }, line: ["run out (Tom Ashby)", "run out (Ashby)"], facts: [] });
  });

  it("a bowler's wickets: the side that bowls", () => {
    const five = came([{ ...EVENT, type: "bowler_milestone", player_id: state.bowler_id!, name: "Faisal Khan", value: 5, wickets: 5, runs: 31, balls: 23 }]);
    expect(five).toMatchObject({ word: "Five wickets", usual: true, side: { code: "HAW" }, person: { name: "Faisal Khan" }, figure: { value: "5-31", note: "3.5 overs" } });
  });

  it("a title of its own, a free hit, and a card before there is a score", () => {
    const double = came([{ ...EVENT, type: "batter_milestone", player_id: state.striker_id!, name: "Ravi Iyer", value: 200, runs: 201, balls: 120, fours: 20, sixes: 11 }]);
    expect(double).toMatchObject({ word: "Double hundred", usual: false, figure: { value: "201", note: "120 balls" } });
    expect(asked("free_hit")).toMatchObject({ word: "Free hit", person: { name: "Ravi Iyer" }, line: ["Only a run out counts"] });
    expect(at(stingFor("four", null, "s"), null)).toEqual({ word: "Four", usual: true, side: null, person: null, figure: null, line: [], facts: [] });
    expect(at({ id: "s", type: "milestone", title: "Super over", subtitle: "Coming up", durationMs: 1 })).toMatchObject({ word: "Super over", usual: false, person: null, line: ["Coming up"] });
  });
});
