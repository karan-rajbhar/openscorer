import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveEvent } from "~/lib/firebase/types";
import { DEFAULT_AUTO_RULES, type OverlayCommandInput } from "~/lib/overlay-state";
import type { LiveMatchState } from "../types";
import { inputOf, Stream } from "./__fixtures__/stream";
import type { ShowInput } from "./types";

const NOW = 1_800_000_000_000;
const S = 1000;

const ev = (type: LiveEvent["type"], extra: Partial<LiveEvent> = {}): LiveEvent => ({
  type,
  player_id: null,
  name: "A Player",
  value: null,
  runs: null,
  balls: null,
  wickets: null,
  number: null,
  ...extra,
});
/** In the middle of an over of the first innings: 7.2. */
const IN_PLAY: LiveMatchState = {
  ...DEMO_MATCH_STATE,
  events: [],
  innings_number: 1,
  target_runs: null,
  runs_needed: null,
  balls_remaining: null,
  total_balls: 44,
  total_runs: 60,
  total_wickets: 2,
  last_ball_seq: 47,
  this_over_balls: "0 1",
  partnership_runs: 45,
  striker_runs: 61,
  last_ball_runs: 1,
  last_ball_is_wicket: false,
  updated_at: new Date(NOW - 20 * S).toISOString(),
  last_change_at: new Date(NOW - 20 * S).toISOString(),
};
const stream = (over: Partial<LiveMatchState> = {}, input: Partial<ShowInput> = {}) =>
  new Stream(inputOf({ ...IN_PLAY, ...over }, input), NOW);
let seq = 0;
/** The next ball, with what it did. */
const ball = (s: Stream, events: LiveEvent[] = [], over: Partial<LiveMatchState> = {}) => {
  seq += 1;
  const { total_balls, last_ball_seq } = s.input.state;
  s.row({ last_ball_seq: (last_ball_seq ?? 0) + 1, total_balls: (total_balls ?? 0) + 1, last_ball_commentary: `${seq}`, events, ...over });
};
/** The over's last ball, and nobody named for the next. */
const lastBall = (s: Stream, events: LiveEvent[] = [], over: Partial<LiveMatchState> = {}) =>
  ball(s, [...events, ev("over_end", { number: 8, runs: 6 })], { total_balls: 48, this_over_balls: "", bowler_id: null, current_bowler_name: null, ...over });
const named = (s: Stream, name = "B Bowler") =>
  s.row({ bowler_id: `id-${name}`, current_bowler_name: name, events: [ev("new_bowler", { name })] }, false);
/** What is seen from now on, second by second, without what stays the same. */
const seen = (s: Stream, seconds: number) => {
  const out: string[] = [];
  for (let i = 0; i <= seconds; i += 1) {
    if (i) s.wait(1);
    if (!i || s.words !== out.at(-1)!.replace(/^\d+ ?/, "")) out.push(`${i} ${s.words}`.trim());
  }
  return out;
};
const strap = (title: string, seconds: number): OverlayCommandInput => ({
  type: "SHOW_STRAP",
  strap: { id: title, type: "custom", title, durationMs: seconds * S },
});

describe("the moments", () => {
  it("come one after another: the card, who is out, the new batter", () => {
    const s = stream();
    ball(s, [ev("wicket")], { striker_id: null, striker_name: null, partnership_runs: null });
    s.wait(9);
    s.row({ striker_id: "n", striker_name: "New", striker_runs: 0, events: [ev("new_batter")] }, false);
    const early = stream();
    ball(early, [ev("wicket")]);
    expect(seen(early, 14)).toEqual(["0 sting:wicket", "6 strap:last_wicket", "14"]);
    expect(s.words).toBe("strap:last_wicket");
    expect(seen(s, 13)).toEqual(["0 strap:last_wicket", "5 strap:new_batter", "13"]);
  });

  it("let the end of an over finish before the next bowler", () => {
    const s = stream();
    lastBall(s);
    s.wait(1);
    named(s);
    // Then one more line, as it was a quiet over.
    expect(seen(s, 30)).toEqual(["0 strap:over_end", "7 strap:new_bowler", "13 view:16", "21"]);
  });

  it("make way before what waits is old", () => {
    const s = stream();
    lastBall(s, [ev("six")], { last_ball_runs: 6 });
    s.wait(1);
    named(s);
    // The six until 5, the end of the over until 13: the bowler has waited since 1.
    expect(seen(s, 26)).toEqual(["0 sting:six", "4 strap:over_end", "9 strap:new_bowler", "15", "18 view:16", "26"]);
  });

  it("are told on one ball at most two after the other, and nothing late", () => {
    const s = stream();
    ball(s, [ev("wicket"), ev("hat_trick")]);
    expect(seen(s, 25)).toEqual(["0 sting:wicket", "6 sting:hat_trick", "14 strap:last_wicket", "22"]);
  });

  it("of several balls at once keep the most telling card", () => {
    const s = stream();
    ball(s, [ev("four")]);
    s.wait(0.2);
    ball(s, [ev("six")]);
    s.wait(0.2);
    ball(s, [ev("wicket")]);
    s.wait(0.2);
    ball(s, [ev("four")]);
    s.wait(0.2);
    ball(s, []);
    expect(seen(s, 24)).toEqual(["0 sting:four", "4 sting:wicket", "10 strap:last_wicket", "18"]);
  });

  it("go with an undo", () => {
    const s = stream();
    const before = s.input.state;
    ball(s, [ev("wicket")]);
    s.wait(7);
    expect(s.words).toBe("strap:last_wicket");
    s.row({ ...before, events: [] });
    expect(s.words).toBe("");
    expect(seen(s, 20)).toEqual(["0"]);
  });

  it("say nothing of history: the first row, one that comes late", () => {
    const s = stream({ events: [ev("wicket")] });
    expect(seen(s, 20)).toEqual(["0"]);
    // A page that was without a signal for a minute.
    s.wait(60);
    s.set({ state: { ...IN_PLAY, last_ball_seq: 48, events: [ev("six")], updated_at: new Date(s.now - 30 * S).toISOString() } });
    expect(s.words).toBe("");
  });

  it("ask for the replays their rules want", () => {
    const s = stream({}, { doc: { match_id: "", version: 1, last_command_id: null, at: 0, scene: {}, strap: null, cue: null, auto: { ...DEFAULT_AUTO_RULES, replay_six: { on: true, seconds: 20 } } } });
    ball(s, [ev("six")]);
    expect(s.replays).toMatchObject([{ kind: "replay", reason: "six" }]);
  });
});

describe("a line that names somebody", () => {
  const who = (id: string) => ({ player_id: id, name: `Player ${id}` });
  const out = (id: string) => ({ last_wicket: { ...DEMO_MATCH_STATE.last_wicket!, ...who(id) } });
  const wicket = () => {
    const s = stream(out("before"));
    ball(s, [ev("wicket", who("a"))], out("a"));
    return s;
  };

  it("goes once the last wicket is another", () => {
    const s = wicket();
    s.wait(7);
    expect(s.words).toBe("strap:last_wicket");
    s.row({ ...out("before"), total_wickets: 2 });
    expect(seen(s, 8)).toEqual(["0"]);
    // Undone and bowled again, on a page that sees one step only.
    const jump = wicket();
    jump.wait(7);
    ball(jump, [ev("four")], out("before"));
    expect(seen(jump, 14)).toEqual(["0 sting:four", "4"]);
  });

  it("stays when the wicket is put right and the batter is the same", () => {
    const s = wicket();
    s.wait(7);
    s.row({ ...out("a") });
    expect(seen(s, 8)).toEqual(["0 strap:last_wicket", "7"]);
  });

  it("never comes for one who was chosen by mistake", () => {
    const s = stream({ striker_id: null, striker_name: null });
    lastBall(s);
    s.wait(1);
    s.row({ bowler_id: "x", events: [ev("new_bowler", who("x"))] }, false);
    s.wait(1);
    s.row({ striker_id: "y", events: [ev("new_batter", who("y"))] }, false);
    s.wait(1);
    s.row({ bowler_id: "b", events: [ev("new_bowler", who("b"))] }, false);
    s.wait(1);
    s.row({ striker_id: "a", events: [ev("new_batter", who("a"))] }, false);
    const titles = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      s.wait(1);
      if (s.onAir.strap) titles.add(s.onAir.strap.title);
    }
    expect([...titles]).toEqual(["6 runs", "Player b", "Player a"]);
  });

  it("does not become another's when the strike changes", () => {
    const s = stream({ total_balls: 43, last_ball_seq: 46, striker_id: "a", non_striker_id: "b", striker_runs: 61, non_striker_runs: 3, partnership_runs: 3, current_bowler_name: null });
    s.wait(57);
    expect(s.words).toBe("view:16");
    ball(s, [], { striker_id: "b", non_striker_id: "a", striker_runs: 3, non_striker_runs: 62 });
    expect(s.words).toBe("");
  });
});

describe("a ball put right", () => {
  const who = { player_id: "a", name: "A Batter" };
  const breakRow: Partial<LiveMatchState> = { innings_number: 2, total_balls: 0, total_runs: 0, this_over_balls: "", target_runs: 151, runs_needed: 151, balls_remaining: 120, last_ball_seq: null, striker_id: null, non_striker_id: null, bowler_id: null, last_wicket: null };

  it("takes along what was said of it", () => {
    const s = stream();
    ball(s, [ev("four", who), ev("batter_milestone", { ...who, value: 50 })]);
    s.wait(2);
    // A name in the squad is put right: that is nothing about the ball.
    s.row({ events: [] }, false);
    expect(s.words).toBe("sting:four");
    s.row({ events: [], last_ball_runs: 0 });
    expect(seen(s, 20)).toEqual(["0"]);
    const over = stream();
    lastBall(over);
    over.wait(1);
    over.row({ events: [], last_ball_runs: 0 });
    expect(over.words).toBe("");
  });

  it("leaves a break and the producer's own as they are", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("innings_end")], breakRow);
    const innings = [{ innings_number: 2, created_at: s.input.state.updated_at }] as never;
    s.set({ match: { ...DEMO_MATCH_DETAILS, innings: [...DEMO_MATCH_DETAILS.innings!.filter((i) => i.innings_number === 1), ...innings] } });
    s.wait(20);
    expect(s.words).toBe("view:14");
    s.row({ events: [], target_runs: 150 });
    expect(seen(s, 20)).toEqual(["0 view:14", "18 view:2"]);
    s.wait(17);
    expect(s.words).toBe("view:3");
    s.wait(16);
    expect(s.words).toBe("strap:target");
    s.row({ events: [], target_runs: 149 });
    expect(s.words).toBe("strap:target");
    s.send({ type: "TRIGGER_STING", stingType: "four", id: "c1" });
    s.row({ events: [], target_runs: 148 });
    expect(s.words).toBe("sting:four");
  });
});

describe("the toss", () => {
  const pre: Partial<LiveMatchState> = { status: "scheduled", innings_number: null, total_balls: null, toss_winner_team_id: null, toss_decision: null, striker_id: null, striker_name: null, non_striker_id: null, non_striker_name: null, bowler_id: null, current_bowler_name: null };

  it("has its card at once, until the players are out", () => {
    const s = stream(pre);
    s.row({ status: "live", innings_number: 1, total_balls: 0, this_over_balls: "", toss_winner_team_id: DEMO_MATCH_DETAILS.team1_id, toss_decision: "bat" }, false);
    expect(s.words).toBe("card:toss");
    s.wait(5);
    s.row({ striker_id: "a", striker_name: "A", non_striker_id: "b", non_striker_name: "B", events: [ev("new_batter"), ev("new_batter")] }, false);
    expect(s.words).toBe("card:toss");
    s.wait(3);
    named(s);
    expect(s.words).toBe("strap:new_batter");
  });

  it("has no card once a ball is bowled, on a page that hears of both at once", () => {
    const s = stream(pre);
    s.row({ status: "live", innings_number: 1, total_balls: 1, this_over_balls: "1", last_ball_seq: 1, toss_winner_team_id: DEMO_MATCH_DETAILS.team1_id, toss_decision: "bat", striker_id: "a", striker_name: "A", non_striker_id: "b", non_striker_name: "B", bowler_id: "c", current_bowler_name: "C" });
    expect(s.words).toBe("");
  });
});

describe("the producer's own", () => {
  it("full card stays, and nothing comes by itself but an event card", () => {
    const s = stream();
    s.send({ type: "SHOW_CARD", card: "scorecard" });
    ball(s, [ev("wicket")]);
    expect(seen(s, 90)).toEqual(["0 sting:wicket", "6 card:scorecard"]);
    // Taken off, nothing that had waited comes.
    s.send({ type: "HIDE_CARD" });
    expect(s.words).toBe("");
  });

  it("goes at its time", () => {
    const s = stream();
    s.send({ type: "SHOW_CARD", card: "scorecard", durationMs: 12 * S });
    expect(seen(s, 20)).toEqual(["0 card:scorecard", "12"]);
  });

  it("lower third is waited for a little", () => {
    const s = stream();
    s.send(strap("Hello", 8));
    s.wait(3);
    lastBall(s);
    // The over ended 5 s before: that is still news.
    expect(seen(s, 14)).toEqual(["0 strap:custom", "5 strap:over_end", "13"]);
    const long = stream();
    long.send(strap("Hello", 15));
    lastBall(long);
    expect(seen(long, 20)).toEqual(["0 strap:custom", "15"]);
  });

  it("cuts off what had come by itself, and that does not come back", () => {
    const s = stream();
    lastBall(s);
    s.wait(2);
    s.send(strap("Hello", 3));
    expect(seen(s, 5)).toEqual(["0 strap:custom", "3"]);
  });

  it("line takes away the card that would hide it, and that does not come back", () => {
    const s = stream();
    s.send({ type: "SHOW_CARD", card: "scorecard" });
    s.send({ ...strap("Hello", 3), alone: true });
    expect(seen(s, 10)).toEqual(["0 strap:custom", "3"]);
  });

  it("card without anything on it does not stand in the way", () => {
    const s = stream();
    s.send({ type: "SHOW_CARD", card: "result" });
    lastBall(s);
    expect(s.words).toBe("strap:over_end");
  });

  it("event card is not played again for the ball it was about", () => {
    const s = stream();
    s.send({ type: "TRIGGER_STING", stingType: "four", id: "c1" });
    s.wait(6);
    ball(s, [ev("four"), ev("batter_milestone", { value: 50 })]);
    expect(s.words).toBe("sting:fifty");
    s.wait(12);
    ball(s, [ev("four")]);
    expect(s.words).toBe("sting:four");
    // The other way round: the ball's own is on air, the key changes nothing.
    const id = s.onAir.sting!.id;
    s.wait(1);
    s.send({ type: "TRIGGER_STING", stingType: "four", id: "c2" });
    expect(s.onAir.sting!.id).toBe(id);
    expect(seen(s, 6)).toEqual(["0 sting:four", "3"]);
  });

  it("event card is seen by a page that opens a moment later, not by one long after", () => {
    const s = stream();
    s.send({ type: "TRIGGER_STING", stingType: "six", id: "c1" });
    s.wait(3);
    expect(s.reloaded().words).toBe("sting:six");
    s.wait(8);
    expect(s.reloaded().words).toBe("");
  });
});

describe("an event card", () => {
  const automatic = (s: Stream) => s.onAir.automatic.map(({ lane, rule }) => `${lane} ${rule}`);

  it("ends the line that had come by itself: not a second of it comes back", () => {
    const s = stream();
    s.row({ striker_id: "n", striker_name: "New", striker_runs: 0, events: [ev("new_batter")] }, false);
    s.wait(3);
    expect(s.words).toBe("strap:new_batter");
    ball(s, [ev("four")]);
    expect(automatic(s)).toEqual(["sting sting_four"]);
    expect(seen(s, 12)).toEqual(["0 sting:four", "4"]);
  });

  it("of the producer's ends a card of the show, on every page", () => {
    const s = stream();
    lastBall(s, [], { total_balls: 60 });
    s.wait(6);
    expect(s.words).toBe("view:3");
    s.send({ type: "TRIGGER_STING", stingType: "four", id: "c1" });
    expect(automatic(s)).toEqual([]);
    expect(seen(s, 5)).toEqual(["0 sting:four", "4"]);
    expect(s.reloaded().words).not.toContain("view");
  });

  it("gives the producer's own back, and says what has to be read for it", () => {
    const s = stream();
    s.send(strap("Hello", -1));
    ball(s, [ev("six")]);
    expect(seen(s, 60)).toEqual(["0 sting:six", "5 strap:custom"]);
    s.send({ type: "SHOW_CARD", card: "scorecard" });
    ball(s, [ev("six")]);
    expect(s.onAir).toMatchObject({ card: "none", soon: { card: "scorecard", view: null } });
    s.wait(5);
    expect(s.onAir).toMatchObject({ card: "scorecard", soon: null });
  });

  it("gives nothing back with less than three seconds left, and what waited has the place", () => {
    const wicket = (seconds: number) => {
      const s = stream();
      s.send(strap("Hello", seconds));
      ball(s, [ev("wicket")]);
      return seen(s, 20);
    };
    expect(wicket(10)).toEqual(["0 sting:wicket", "6 strap:custom", "10 strap:last_wicket", "18"]);
    expect(wicket(8)).toEqual(["0 sting:wicket", "6 strap:last_wicket", "14"]);
    const card = stream();
    card.send({ type: "SHOW_CARD", card: "scorecard", durationMs: 7 * S });
    ball(card, [ev("six")]);
    expect(seen(card, 20)).toEqual(["0 sting:six", "5"]);
  });
});

describe("taking off", () => {
  it("takes off what is up in that place, whoever put it there", () => {
    const s = stream();
    ball(s, [ev("wicket")]);
    s.wait(7);
    s.send({ type: "HIDE_CARD" });
    expect(s.words).toBe("strap:last_wicket");
    s.send({ type: "HIDE_STRAP" });
    expect(s.words).toBe("");
    expect(seen(s, 10)).toEqual(["0"]);
  });

  it("clears the event card, and what still waited", () => {
    const s = stream();
    ball(s, [ev("wicket"), ev("hat_trick")]);
    s.wait(1);
    s.send({ type: "PANIC_CLEAR" });
    expect(seen(s, 20)).toEqual(["0"]);
  });
});

describe("a hold", () => {
  it("plays nothing, and nothing afterwards of what happened meanwhile", () => {
    const s = stream();
    s.send({ type: "SET_HOLD", hold: "card" });
    ball(s, [ev("four")]);
    s.send({ type: "TRIGGER_STING", stingType: "six", id: "c1" });
    expect(s.words).toBe("");
    s.wait(1);
    s.send({ type: "SET_HOLD", hold: null });
    expect(s.words).toBe("");
    ball(s, [ev("four")]);
    expect(s.words).toBe("sting:four");
  });
});

describe("the turns", () => {
  const breakRow: Partial<LiveMatchState> = { innings_number: 2, total_balls: 0, total_runs: 0, total_wickets: 0, this_over_balls: "", target_runs: 151, runs_needed: 151, balls_remaining: 120, last_ball_seq: null, striker_id: null, striker_name: null, non_striker_id: null, non_striker_name: null, bowler_id: null, current_bowler_name: null };

  it("wait for the last ball's cards, then run by the clock", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("wicket"), ev("bowler_milestone", { value: 5, wickets: 5 }), ev("over_end"), ev("innings_end")], breakRow);
    expect(seen(s, 70)).toEqual(["0 sting:wicket", "6 sting:five_for", "14 view:14", "38 view:2", "53 view:3", "68 strap:target"]);
  });

  it("are the same on a page opened in the middle", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("innings_end")], breakRow);
    for (let i = 0; i < 40; i += 1) {
      s.wait(7);
      expect(s.reloaded().words, `after ${i * 7} s`).toBe(s.words);
    }
  });

  it("are joined by a page whose signal is back: the match has ended meanwhile", () => {
    const over = { status: "completed", result_description: "Harbour Hawks won by 4 wickets", last_ball_seq: 48 };
    /** Hears so late of the last ball. */
    const after = (seconds: number) => {
      const s = stream();
      s.wait(seconds);
      s.set({ state: { ...IN_PLAY, ...over, updated_at: new Date(NOW).toISOString(), last_change_at: new Date(NOW).toISOString() } });
      return seen(s, 25);
    };
    expect(after(30)).toEqual(["0 card:result", "23"]);
    // Three seconds of it would only flicker.
    expect(after(50)[0]).toBe("0");
  });

  it("make way for a line of the producer's, and go on with the next", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("innings_end")], breakRow);
    s.wait(40);
    expect(s.words).toBe("view:2");
    s.send({ ...strap("Hello", 3), alone: true });
    expect(seen(s, 20)).toEqual(["0 strap:custom", "3", "13 view:3"]);
  });

  it("leave both openers their line, whatever the break is showing", () => {
    for (let after = 10; after < 130; after += 1) {
      const s = stream({ total_balls: 119, last_ball_seq: 125 });
      ball(s, [ev("innings_end")], breakRow);
      s.wait(after);
      const openers = { striker_id: "a", striker_name: "A", non_striker_id: "b", non_striker_name: "B" };
      s.row({ ...openers, events: [ev("new_batter", { name: "A" }), ev("new_batter", { name: "B" })] }, false);
      const introduced = new Set<string>();
      for (let i = 0; i < 20; i += 1) {
        if (s.onAir.strap?.type === "new_batter") introduced.add(s.onAir.strap.title);
        s.wait(1);
      }
      expect([...introduced], `named after ${after} s`).toEqual(["A", "B"]);
    }
  });

  it("begin anew when the last ball was put right", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    const before = s.input.state;
    ball(s, [ev("innings_end")], breakRow);
    s.wait(20);
    expect(s.words).toBe("view:14");
    s.row({ ...before, events: [] });
    s.wait(5);
    expect(s.words).toBe("");
    ball(s, [ev("innings_end")], breakRow);
    expect(seen(s, 40)).toEqual(["0", "8 view:14", "38 view:2"]);
  });

  it("are skipped one by one, and rest after two", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("innings_end")], breakRow);
    s.wait(20);
    s.send({ type: "SET_BROADCAST_VIEW", broadcastView: null });
    expect(seen(s, 20)).toEqual(["0", "18 view:2"]);
    s.wait(3);
    s.send({ type: "SET_BROADCAST_VIEW", broadcastView: null });
    expect(seen(s, 300)).toEqual(["0"]);
    // Until the match goes on.
    s.row({ striker_id: "a", striker_name: "A", non_striker_id: "b", non_striker_name: "B" }, false);
    expect(seen(s, 35)).toEqual(["0", "30 view:2"]);
  });

  it("give a full card between two overs only until the next bowler is named", () => {
    const s = stream();
    lastBall(s, [], { total_balls: 60 });
    expect(seen(s, 8)).toEqual(["0 strap:over_end", "5 view:3"]);
    named(s);
    expect(s.words).toBe("strap:new_bowler");
  });

  it("say who put it up, until when, and what comes next", () => {
    const s = stream({ total_balls: 119, last_ball_seq: 125 });
    ball(s, [ev("innings_end")], breakRow);
    expect(s.onAir.automatic).toEqual([]);
    expect(s.onAir.soon).toEqual({ view: "14", card: "none" });
    s.wait(8);
    expect(s.onAir.automatic).toEqual([{ lane: "full", rule: "innings_break", until: NOW + 38 * S }]);
    s.wait(30);
    expect(s.onAir.soon).toEqual({ view: "3", card: "none" });
    s.send({ type: "SHOW_CARD", card: "scorecard" });
    expect(s.onAir.automatic).toEqual([]);
  });

  it("show nothing whose rule is off, even when it was on air", () => {
    const s = stream();
    ball(s, [ev("wicket")]);
    const auto = Object.fromEntries(Object.entries(DEFAULT_AUTO_RULES).map(([id, r]) => [id, { ...r, on: false }]));
    s.send({ type: "SET_AUTO", auto });
    expect(s.words).toBe("");
    ball(s, [ev("six"), ev("over_end")], { total_balls: 60, this_over_balls: "", bowler_id: null });
    expect(seen(s, 300)).toEqual(["0"]);
  });
});
