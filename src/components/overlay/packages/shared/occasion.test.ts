import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Match } from "~/lib/match-types";
import { galleryMatch } from "../gallery-data";
import { roundOf } from "./facts";
import { useOccasion } from "./occasion";

const { state, match } = galleryMatch("pre", "normal");
const tell = (over: Partial<Match> | null, now = state) => renderHook(() => useOccasion(now, over && { ...match!, ...over })).result.current;

describe("what the opener tells", () => {
  it("which match, where, when and the toss", () => {
    expect(tell({ scheduled_at: new Date(2026, 11, 25, 19, 30).toISOString(), venue: "Riverside Oval" }, { ...state, title: "Metro T20 League · Final", tournament_name: "Metro T20 League" })).toEqual({
      event: "Metro T20 League",
      round: "Final",
      venue: "Riverside Oval",
      day: "Friday 25 December",
      time: "7:30 PM",
      toss: "Harbour Hawks won the toss and chose to bat",
    });
  });

  it("nothing it does not know", () => {
    const bare = { ...state, title: `${state.team1_name} vs ${state.team2_name}`, tournament_name: null, venue: null, toss_winner_team_id: null };
    expect(tell({ scheduled_at: null, venue: null }, bare)).toEqual({ event: null, round: null, venue: null, day: null, time: null, toss: null });
    expect(tell(null, bare).day).toBeNull();
  });

  it("the round, without the names and the tournament's", () => {
    const of = (title: string, tournament_name: string | null = "Metro T20 League") => roundOf({ title, tournament_name, team1_name: "Harbour Kites", team2_name: "Mill Owls" });
    expect(of("Semi-final 1: Harbour Kites vs Mill Owls")).toBe("Semi-final 1");
    expect(of("Harbour Kites vs Mill Owls (Round 2)")).toBe("Round 2");
    expect(of("Metro T20 League - Final")).toBe("Final");
    expect(of("Metro T20 League")).toBeNull();
    expect(of("Sunday tennis ball", null)).toBe("Sunday tennis ball");
  });
});
