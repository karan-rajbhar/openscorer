import { describe, expect, it } from "vitest";
import { contrastRatio, luminance } from "../overlay-themes";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch, type GalleryState } from "./gallery-data";
import { overlayPhaseOf, overTokens } from "./shared/facts";

/** Every text in it, whatever holds it. */
const texts = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value && typeof value === "object"
      ? Object.values(value).flatMap(texts)
      : [];
/** While somebody is in. */
const IN_PLAY = ["first", "live"] as const satisfies GalleryState[];

describe.each(GALLERY_DATA)("%s data", (data) => {
  it("is at the moment it is asked for", () => {
    const at = GALLERY_STATES.map((s) => {
      const { state } = galleryMatch(s, data);
      return [s, overlayPhaseOf(state), state.innings_number, !!state.target_runs];
    });
    expect(at).toEqual([
      ["pre", "pre", null, false],
      ["first", "live", 1, false],
      ["live", "live", 2, true],
      ["break", "break", 2, true],
      ["result", "done", 2, true],
    ]);
  });
});

describe("long", () => {
  it.each(GALLERY_STATES)("has names as long as they can be typed (%s)", (at) => {
    const { state, match, snapshots, sponsors } = galleryMatch(at, "long");
    const teams = [state.team1_name, state.team2_name, match.team1?.name, match.team2?.name, snapshots.nextFixture?.team1];
    const people = [state.striker_name, state.non_striker_name, state.current_bowler_name, state.last_wicket?.name];
    for (const name of teams) expect(name!.length, name!).toBeGreaterThan(40);
    for (const name of people) if (name) expect(name.length, name).toBeGreaterThan(24);
    // No more than the forms take.
    for (const name of [...teams, ...people]) expect(name?.length ?? 0, name!).toBeLessThanOrEqual(60);
    for (const code of [state.team1_short_name, state.team2_short_name, match.team1?.short_name]) expect(code).toHaveLength(5);
    expect(state.tournament_name!.length).toBeGreaterThan(40);
    expect(state.venue!.length).toBeGreaterThan(40);
    expect(sponsors[0]!.name.length).toBeGreaterThan(30);
    // The same name wherever it stands, a sentence's too.
    expect(texts([state, match, snapshots]).join("\n")).not.toMatch(/Riverside Rangers|Harbour Hawks|Ravi Iyer/);
  });

  it("has cards as full as they get: nobody waits to bat, eight have bowled", () => {
    for (const inn of galleryMatch("live", "long").match.innings!) {
      const nine = Array.from({ length: 9 }, (_, i) => i + 1);
      expect(inn.batting_performances!.map((b) => [b.batting_position, b.is_out])).toEqual([...nine.map((n) => [n, true]), [10, false], [11, false]]);
      expect(new Set(inn.batting_performances!.map((b) => b.user?.full_name)).size).toBe(11);
      expect(inn.fall_of_wickets!.map((f) => f.wicket_number)).toEqual(nine);
      expect(inn.partnerships!.filter((p) => p.wicket_number)).toHaveLength(9);
      expect(new Set(inn.bowling_performances!.map((b) => b.user?.full_name)).size).toBe(8);
      expect(inn.total_wickets).toBe(9);
    }
  });

  it("has figures of three digits, an over of ten balls and two pale sides", () => {
    const { state } = galleryMatch("live", "long");
    for (const n of [state.total_runs, state.striker_runs, state.non_striker_runs, state.bowler_runs, state.partnership_runs]) {
      expect(n).toBeGreaterThan(99);
    }
    expect(overTokens(state)).toHaveLength(10);
    const { team1, team2 } = state.team_colors!;
    for (const side of [team1, team2]) expect(luminance(side!.primary!)).toBeGreaterThan(0.7);
  });
});

describe("alone", () => {
  it.each(IN_PLAY)("has nobody at the other end (%s)", (at) => {
    const { state } = galleryMatch(at, "alone");
    expect(state).toMatchObject({ bats_alone: true, striker_name: expect.any(String) as string, non_striker_id: null, non_striker_name: null, non_striker_runs: null, non_striker_balls: null });
  });
});

describe("photos", () => {
  it.each(GALLERY_STATES)("has a picture of everybody, drawn here (%s)", (at) => {
    const { state, match, sponsors, career } = galleryMatch(at, "photos");
    const pictures = [
      ...[match.team1, match.team2].flatMap((t) => t!.team_players!.map((p) => p.user!.avatar_url)),
      state.team1_logo_url,
      state.team2_logo_url,
      match.team1!.logo_url,
      ...sponsors.map((s) => s.logoUrl),
      career.avatarUrl,
      ...(match.player_of_the_match ? [match.player_of_the_match.avatar_url] : []),
    ];
    for (const src of pictures) expect(src).toMatch(/^data:image\/svg\+xml,/);
  });

  it("has two sides in nearly the same dark blue", () => {
    const { team1, team2 } = galleryMatch("live", "photos").state.team_colors!;
    expect(contrastRatio(team1!.primary!, team2!.primary!)).toBeLessThan(1.2);
    expect(luminance(team1!.primary!)).toBeLessThan(0.05);
  });
});

describe("bare", () => {
  it.each(GALLERY_STATES)("has two short names and nothing else that somebody typed (%s)", (at) => {
    const { state, match, snapshots, career } = galleryMatch(at, "bare");
    const nothing = { venue: null, umpire1_name: null, umpire2_name: null, toss_winner_team_id: null, toss_decision: null };
    expect(state).toMatchObject({ ...nothing, team1_name: "Reds", team2_name: "Blues", tournament_name: null, team1_short_name: null, team2_short_name: null, team_colors: null });
    expect(match).toMatchObject({ ...nothing, tournament: null, team1: { name: "Reds", short_name: null }, team2: { name: "Blues", short_name: null } });
    expect(snapshots).toEqual({ series: {} });
    expect(career.career).toBeNull();
  });

  it.each(IN_PLAY)("waits for the innings' first ball, on its card too (%s)", (at) => {
    const { state, match } = galleryMatch(at, "bare");
    const none = { total_runs: 0, total_wickets: 0, total_balls: 0 };
    expect(state).toMatchObject({ ...none, striker_runs: 0, non_striker_balls: 0, bowler_runs: 0, last_wicket: null });
    const card = match.innings!.find((i) => i.innings_number === state.innings_number)!;
    expect(card).toMatchObject({ ...none, is_completed: false, fall_of_wickets: [], partnerships: [], ball_by_ball: [] });
    // The two who open and the bowler, who have done nothing yet.
    expect(card.batting_performances!.map((b) => [b.user?.full_name, b.runs_scored, b.is_current_batsman, b.is_striker])).toEqual(
      expect.arrayContaining([
        [state.striker_name, 0, true, true],
        [state.non_striker_name, 0, true, false],
      ]),
    );
    expect(card.batting_performances).toHaveLength(2);
    expect(card.bowling_performances!.map((b) => [b.user?.full_name, b.balls_bowled, b.is_current_bowler])).toEqual([[state.current_bowler_name, 0, true]]);
    // The one before it is over; the next is not there yet.
    const others = match.innings!.filter((i) => i !== card);
    expect(others.map((i) => [i.innings_number, i.is_completed])).toEqual(at === "live" ? [[1, true]] : []);
  });

  it("needs what its chase needs", () => {
    const { state } = galleryMatch("live", "bare");
    expect(state).toMatchObject({ target_runs: 157, runs_needed: 157, balls_remaining: 120, required_run_rate: 7.85 });
  });
});
