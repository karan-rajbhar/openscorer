import { describe, expect, it } from "vitest";
import {
  oversFromBalls,
  ballsFromOvers,
  bowlerBalls,
  hasBowled,
  strikeRate,
  economyRate,
  deliveryLabel,
  deliveryLabelKind,
  dismissalText,
  fieldingCreditOf,
  isLegalDeliveryLabel,
  isWicketFall,
  formatDismissalType,
  formatExtraType,
  formatStatus,
  formatTournamentFormat,
  formatPlayerRole,
  roleMark,
  squadRoleLine,
  formatClubType,
  formatTeamType,
  scoreLine,
  teamName,
  formatDecimalOvers,
  formatBowlerOvers,
  bowlerEconomy,
  formatFowOvers,
  topBatters,
  topBowlers,
  inningsForTeam,
  runRate,
  inningsBalls,
  ballsRemaining,
  requiredRunRate,
  calculatePlayerOfTheMatch,
  rankPlayersByImpact,
  calculateSuperstars,
  formatMatchResult,
  endWithoutWinner,
  type MatchResultContext,
  chaseLine,
  dlsRevisionFor,
  displayStatusOf,
  inningsOvers,
  matchFormatLabel,
  matchFormatName,
  namedFormat,
} from "./cricket";
import type { PutThrough } from "./firebase/types";
import type { BowlingPerformance, FallOfWicket, Innings } from "./match-types";
import { makeInnings, makeMatch } from "~/test/factories";

describe("cricket math & formatting utilities", () => {
  describe("oversFromBalls", () => {
    it("formats 0 balls", () => {
      expect(oversFromBalls(0)).toBe("0.0");
    });

    it("formats balls within the first over", () => {
      expect(oversFromBalls(1)).toBe("0.1");
      expect(oversFromBalls(5)).toBe("0.5");
    });

    it("formats full overs", () => {
      expect(oversFromBalls(6)).toBe("1.0");
      expect(oversFromBalls(12)).toBe("2.0");
      expect(oversFromBalls(120)).toBe("20.0");
    });

    it("formats partial overs", () => {
      expect(oversFromBalls(8)).toBe("1.2");
      expect(oversFromBalls(23)).toBe("3.5");
    });

    it("handles null, undefined, and non-integer inputs gracefully without float drift", () => {
      expect(oversFromBalls(null)).toBe("0.0");
      expect(oversFromBalls(undefined)).toBe("0.0");
      expect(oversFromBalls(8.4)).toBe("1.2");
      expect(oversFromBalls(8.4)).not.toContain("1.2.4");
    });
  });

  describe("ballsFromOvers", () => {
    it("converts 0 overs to 0 balls", () => {
      expect(ballsFromOvers(0)).toBe(0);
    });

    it("converts decimal overs notation back to ball counts", () => {
      expect(ballsFromOvers(1.0)).toBe(6);
      expect(ballsFromOvers(1.2)).toBe(8);
      expect(ballsFromOvers(3.5)).toBe(23);
      expect(ballsFromOvers(20.0)).toBe(120);
    });
  });

  describe("bowlerBalls & hasBowled", () => {
    it("prioritizes balls_bowled when present", () => {
      expect(bowlerBalls({ balls_bowled: 15, overs_bowled: 2.3 })).toBe(15);
    });

    it("falls back to overs_bowled when balls_bowled is 0", () => {
      expect(bowlerBalls({ balls_bowled: 0, overs_bowled: 2.3 })).toBe(15);
    });

    it("identifies whether a player has bowled", () => {
      expect(hasBowled({ balls_bowled: 1, overs_bowled: 0 })).toBe(true);
      expect(hasBowled({ balls_bowled: 0, overs_bowled: 0.1 })).toBe(true);
      expect(hasBowled({ balls_bowled: 0, overs_bowled: 0 })).toBe(false);
    });
  });

  describe("strikeRate", () => {
    it("calculates strike rate accurately", () => {
      expect(strikeRate(50, 25)).toBe("200.0");
      expect(strikeRate(33, 20)).toBe("165.0");
      expect(strikeRate(1, 3)).toBe("33.3");
    });

    it("handles 0 balls or empty inputs gracefully", () => {
      expect(strikeRate(0, 0)).toBe("—");
      expect(strikeRate(null, null)).toBe("—");
      expect(strikeRate(10, undefined)).toBe("—");
    });
  });

  describe("economyRate", () => {
    it("calculates economy rate per 6 legal deliveries", () => {
      expect(economyRate(24, 24)).toBe("6.00");
      expect(economyRate(30, 20)).toBe("9.00");
    });

    it("handles 0 balls or empty inputs gracefully", () => {
      expect(economyRate(0, 0)).toBe("—");
      expect(economyRate(null, null)).toBe("—");
    });
  });

  describe("deliveryLabel", () => {
    it("labels byes and leg byes off a no-ball apart from runs off the bat", () => {
      const nb = { is_wicket: false, extra_type: "no_ball" };
      expect(deliveryLabel({ ...nb, runs_scored: 2, extras: 1 })).toBe("nb+2");
      expect(
        deliveryLabel({ ...nb, runs_scored: 0, extras: 3, no_ball_runs: "bye" }),
      ).toBe("nb+2b");
      expect(
        deliveryLabel({ ...nb, runs_scored: 0, extras: 2, no_ball_runs: "leg_bye" }),
      ).toBe("nb+1lb");
      expect(
        deliveryLabel({ ...nb, runs_scored: 0, extras: 1, no_ball_runs: "bye" }),
      ).toBe("nb");
    });

    it("labels a retirement rh / ro, not as a wicket ball", () => {
      const retired = { is_wicket: true, runs_scored: 0, extras: 0, extra_type: null };
      expect(deliveryLabel({ ...retired, dismissal_type: "retired_hurt" })).toBe("rh");
      expect(deliveryLabel({ ...retired, dismissal_type: "retired_out" })).toBe("ro");
      expect(deliveryLabel({ ...retired, dismissal_type: "run_out" })).toBe("W");
    });

    it("keeps what else a wicket ball brought", () => {
      const out = { is_wicket: true, dismissal_type: "run_out" };
      expect(deliveryLabel({ ...out, runs_scored: 3, extras: 0 })).toBe("W+3");
      expect(
        deliveryLabel({ ...out, runs_scored: 0, extras: 2, extra_type: "bye" }),
      ).toBe("W+b2");
      expect(
        deliveryLabel({ ...out, runs_scored: 1, extras: 1, extra_type: "no_ball" }),
      ).toBe("W+nb+1");
      expect(
        deliveryLabel({
          is_wicket: true,
          dismissal_type: "stumped",
          runs_scored: 0,
          extras: 1,
          extra_type: "wide",
        }),
      ).toBe("W+wd");
      // A bye with nothing run is a plain wicket.
      expect(
        deliveryLabel({ ...out, runs_scored: 0, extras: 0, extra_type: "bye" }),
      ).toBe("W");
    });

    it("counts a wide's runs however they were stored", () => {
      const wide = { is_wicket: false, extra_type: "wide" };
      expect(deliveryLabel({ ...wide, runs_scored: 0, extras: 1 })).toBe("wd");
      expect(deliveryLabel({ ...wide, runs_scored: 0, extras: 3 })).toBe("wd+2");
      expect(deliveryLabel({ ...wide, runs_scored: 2, extras: 1 })).toBe("wd+2");
    });
  });

  describe("deliveryLabelKind", () => {
    it("reads every spelling of deliveryLabel", () => {
      const kinds: Record<string, string> = {
        "0": "dot",
        "1": "run",
        "4": "four",
        "6": "six",
        W: "wicket",
        "W+3": "wicket",
        "W+wd": "wicket",
        "W+nb+1": "wicket",
        wd: "extra",
        "wd+1": "extra",
        nb: "extra",
        "nb+2": "extra",
        "nb+2b": "extra",
        b2: "extra",
        lb1: "extra",
        rh: "event",
        ro: "event",
        p5: "event",
        bon2: "event",
      };
      for (const [label, kind] of Object.entries(kinds)) {
        expect(deliveryLabelKind(label), label).toBe(kind);
      }
    });

    it("counts only what uses up a ball of the over", () => {
      for (const label of ["0", "1", "W", "W+3", "W+b2", "b2", "lb1"]) {
        expect(isLegalDeliveryLabel(label), label).toBe(true);
      }
      for (const label of ["wd", "nb+2", "W+wd", "W+nb+1", "rh", "ro", "p5"]) {
        expect(isLegalDeliveryLabel(label), label).toBe(false);
      }
    });
  });

  describe("isWicketFall", () => {
    it("is every dismissal but retired hurt", () => {
      expect(isWicketFall({ is_wicket: true, dismissal_type: "run_out" })).toBe(true);
      expect(isWicketFall({ is_wicket: true, dismissal_type: "retired_out" })).toBe(true);
      expect(isWicketFall({ is_wicket: true, dismissal_type: "retired_hurt" })).toBe(false);
      expect(isWicketFall({ is_wicket: false })).toBe(false);
    });

    it("returns W for wickets", () => {
      expect(
        deliveryLabel({
          is_wicket: true,
          runs_scored: 0,
          extras: 0,
          extra_type: null,
        }),
      ).toBe("W");
    });

    it("formats wide deliveries with or without extra runs", () => {
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 1,
          extra_type: "wide",
        }),
      ).toBe("wd");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 2,
          extra_type: "wide",
        }),
      ).toBe("wd+1");
    });

    it("formats no-balls from bat runs (scorer sends runs=r, extras=1)", () => {
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 1,
          extra_type: "no_ball",
        }),
      ).toBe("nb");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 2,
          extras: 1,
          extra_type: "no_ball",
        }),
      ).toBe("nb+2");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 4,
          extras: 1,
          extra_type: "no_ball",
        }),
      ).toBe("nb+4");
    });

    it("formats byes, leg-byes, and penalties", () => {
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 4,
          extra_type: "bye",
        }),
      ).toBe("b4");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 1,
          extra_type: "leg_bye",
        }),
      ).toBe("lb1");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 5,
          extra_type: "penalty",
        }),
      ).toBe("p5");
    });

    it("formats normal off-the-bat deliveries", () => {
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 0,
          extras: 0,
          extra_type: null,
        }),
      ).toBe("0");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 1,
          extras: 0,
          extra_type: null,
        }),
      ).toBe("1");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 4,
          extras: 0,
          extra_type: null,
        }),
      ).toBe("4");
      expect(
        deliveryLabel({
          is_wicket: false,
          runs_scored: 6,
          extras: 0,
          extra_type: null,
        }),
      ).toBe("6");
    });
  });

  describe("dismissalText", () => {
    const fow: FallOfWicket[] = [
      {
        id: "f1",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 1,
        batsman_out_id: "u1",
        bowler_id: "b1",
        fielder_id: "f1",
        runs_at_fall: 35,
        overs_at_fall: 4.2,
        bowler: { id: "b1", full_name: "Patel" },
        fielder: { id: "f1", full_name: "Sharma" },
      },
      {
        id: "f2",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 2,
        batsman_out_id: "u2",
        bowler_id: "b1",
        runs_at_fall: 50,
        overs_at_fall: 6.0,
        bowler: { id: "b1", full_name: "Patel" },
      },
    ];

    it("returns 'not out' when batter is not out", () => {
      expect(
        dismissalText(
          { user_id: "u3", is_out: false, dismissal_type: null },
          fow,
        ),
      ).toBe("not out");
    });

    it("formats caught dismissals with fielder and bowler", () => {
      expect(
        dismissalText(
          { user_id: "u1", is_out: true, dismissal_type: "caught" },
          fow,
        ),
      ).toBe("c Sharma b Patel");
    });

    it("formats bowled dismissals with bowler", () => {
      expect(
        dismissalText(
          { user_id: "u2", is_out: true, dismissal_type: "bowled" },
          fow,
        ),
      ).toBe("b Patel");
    });

    it("formats lbw dismissals with bowler", () => {
      expect(
        dismissalText(
          { user_id: "u2", is_out: true, dismissal_type: "lbw" },
          fow,
        ),
      ).toBe("lbw b Patel");
    });

    it("formats run out dismissals with fielder", () => {
      expect(
        dismissalText(
          { user_id: "u1", is_out: true, dismissal_type: "run_out" },
          fow,
        ),
      ).toBe("run out (Sharma)");
    });

    describe("when the bowler fielded", () => {
      const byBowler = [
        {
          batsman_out_id: "u1",
          bowler_id: "b1",
          fielder_id: "b1",
          bowler: { full_name: "Patel" },
          fielder: { full_name: "Patel" },
        },
      ] as never;
      const text = (dismissal_type: string) =>
        dismissalText({ user_id: "u1", is_out: true, dismissal_type }, byBowler);

      it("is c & b only when they caught it", () => {
        expect(text("caught")).toBe("c & b Patel");
      });

      it("keeps a run out or stumping what it was", () => {
        expect(text("run_out")).toBe("run out (Patel)");
        expect(text("stumped")).toBe("st Patel b Patel");
      });
    });

    it("tells two players with the same name apart", () => {
      expect(
        dismissalText({ user_id: "u1", is_out: true, dismissal_type: "caught" }, [
          {
            batsman_out_id: "u1",
            bowler_id: "b1",
            fielder_id: "f1",
            bowler: { full_name: "R Sharma" },
            fielder: { full_name: "R Sharma" },
          },
        ] as never),
      ).toBe("c R Sharma b R Sharma");
    });

    it("does not guess a fielder or a dismissal", () => {
      const noFielder = [
        { batsman_out_id: "u1", bowler_id: "b1", bowler: { full_name: "Patel" } },
      ] as never;
      expect(
        dismissalText(
          { user_id: "u1", is_out: true, dismissal_type: "caught" },
          noFielder,
        ),
      ).toBe("caught b Patel");
      expect(
        dismissalText({ user_id: "u1", is_out: true, dismissal_type: null }, []),
      ).toBe("out");
    });

    it("says retired hurt, not not out", () => {
      expect(
        dismissalText(
          { user_id: "u1", is_out: false, dismissal_type: "retired_hurt" },
          [],
        ),
      ).toBe("retired hurt");
    });
  });

  describe("fieldingCreditOf", () => {
    it("credits only a catch, a stumping or a run out", () => {
      expect(fieldingCreditOf("caught")).toBe("catches");
      expect(fieldingCreditOf("caught and bowled")).toBe("catches");
      expect(fieldingCreditOf("stumped")).toBe("stumpings");
      expect(fieldingCreditOf("run_out")).toBe("run_outs");
      for (const type of ["bowled", "lbw", "obstructing", "hit_wicket", null]) {
        expect(fieldingCreditOf(type)).toBeNull();
      }
    });
  });

  describe("formatDismissalType", () => {
    it("formats known dismissal types into human-friendly strings", () => {
      expect(formatDismissalType("run_out")).toBe("Run out");
      expect(formatDismissalType("bowled")).toBe("Bowled");
      expect(formatDismissalType("caught")).toBe("Caught");
      expect(formatDismissalType("lbw")).toBe("LBW");
      expect(formatDismissalType("stumped")).toBe("Stumped");
      expect(formatDismissalType("hit_wicket")).toBe("Hit wicket");
    });

    it("handles null, undefined, or custom values gracefully", () => {
      expect(formatDismissalType(null)).toBe("Out");
      expect(formatDismissalType(undefined)).toBe("Out");
      expect(formatDismissalType("custom_dismissal")).toBe("Custom dismissal");
    });
  });

  describe("formatExtraType", () => {
    it("formats known extra types into human-friendly strings", () => {
      expect(formatExtraType("no_ball")).toBe("No Ball");
      expect(formatExtraType("leg_bye")).toBe("Leg Bye");
      expect(formatExtraType("wide")).toBe("Wide");
      expect(formatExtraType("bye")).toBe("Bye");
      expect(formatExtraType("penalty")).toBe("Penalty");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatExtraType(null)).toBe("");
      expect(formatExtraType(undefined)).toBe("");
    });
  });

  describe("formatStatus", () => {
    it("formats known statuses into human-friendly strings", () => {
      expect(formatStatus("registration_open")).toBe("Registration open");
      expect(formatStatus("innings_break")).toBe("Innings break");
      expect(formatStatus("in_contention")).toBe("In contention");
      // A match before its start reads as its chip does.
      expect(formatStatus("scheduled")).toBe("Upcoming");
      expect(formatStatus("live")).toBe("Live");
      expect(formatStatus("completed")).toBe("Completed");
      expect(formatStatus("abandoned")).toBe("Abandoned");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatStatus(null)).toBe("");
      expect(formatStatus(undefined)).toBe("");
    });

    it("converts unknown snake_case statuses to sentence case", () => {
      expect(formatStatus("delayed_rain")).toBe("Delayed rain");
    });
  });

  describe("formatTournamentFormat", () => {
    it("formats known tournament formats", () => {
      expect(formatTournamentFormat("round_robin")).toBe("Round robin");
      expect(formatTournamentFormat("league")).toBe("League");
      expect(formatTournamentFormat("knockout")).toBe("Knockout");
      expect(formatTournamentFormat("mixed")).toBe("Mixed");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatTournamentFormat(null)).toBe("League");
      expect(formatTournamentFormat(undefined)).toBe("League");
    });
  });

  describe("formatPlayerRole", () => {
    it("formats known player roles", () => {
      expect(formatPlayerRole("captain")).toBe("Captain");
      expect(formatPlayerRole("vice_captain")).toBe("Vice-captain");
    });

    it("marks a squad role after the name, with a line only for others (M10, P7)", () => {
      expect(roleMark("captain")).toBe(" (c)");
      expect(roleMark("vice_captain")).toBe(" (vc)");
      expect(roleMark("wicket_keeper")).toBe(" (wk)");
      expect(roleMark("player")).toBe("");
      expect(squadRoleLine("player")).toBeNull();
      expect(squadRoleLine(null)).toBeNull();
      expect(squadRoleLine("captain")).toBeNull();
      expect(squadRoleLine("all_rounder")).toBe("All-rounder");
      expect(formatPlayerRole("wicket_keeper")).toBe("Wicket-keeper");
      expect(formatPlayerRole("all_rounder")).toBe("All-rounder");
      expect(formatPlayerRole("batsman")).toBe("Batter");
      expect(formatPlayerRole("bowler")).toBe("Bowler");
      expect(formatPlayerRole("player")).toBe("Player");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatPlayerRole(null)).toBe("Player");
      expect(formatPlayerRole(undefined)).toBe("Player");
    });
  });

  describe("formatClubType", () => {
    it("formats known club types", () => {
      expect(formatClubType("community")).toBe("Community");
      expect(formatClubType("corporate")).toBe("Corporate");
      expect(formatClubType("school")).toBe("School");
      expect(formatClubType("professional")).toBe("Professional");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatClubType(null)).toBe("Community");
      expect(formatClubType(undefined)).toBe("Community");
    });
  });

  describe("formatTeamType", () => {
    it("formats known team types", () => {
      expect(formatTeamType("club")).toBe("Club");
      expect(formatTeamType("match")).toBe("Match");
      expect(formatTeamType("tournament")).toBe("Tournament");
    });

    it("handles null or undefined gracefully", () => {
      expect(formatTeamType(null)).toBe("Club");
      expect(formatTeamType(undefined)).toBe("Club");
    });
  });

  describe("scoreLine, teamName, formatDecimalOvers", () => {
    it("formats scoreLine correctly", () => {
      expect(scoreLine(undefined)).toBe("Yet to bat");
      const inn: Innings = {
        id: "inn1",
        match_id: "m1",
        team_id: "t1",
        innings_number: 1,
        total_runs: 165,
        total_wickets: 4,
        total_balls: 120,
        total_overs: 20,
        is_completed: true,
        extras_total: 5,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 4,
        extras_no_balls: 1,
        extras_penalties: 0,
      };
      expect(scoreLine(inn)).toBe("165/4 (20.0)");
    });

    it("falls back to total_overs when total_balls is missing", () => {
      const inn: Innings = {
        id: "inn1",
        match_id: "m1",
        team_id: "t1",
        innings_number: 1,
        total_runs: 120,
        total_wickets: 4,
        total_balls: 0,
        total_overs: 12.3,
        is_completed: true,
        extras_total: 5,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 4,
        extras_no_balls: 1,
        extras_penalties: 0,
      };
      expect(scoreLine(inn)).toBe("120/4 (12.3)");
    });

    it("resolves teamName from match", () => {
      const match = makeMatch();
      expect(teamName(match, "t1")).toBe("Royal Tigers");
      expect(teamName(match, "t2")).toBe("Coastal Kings");
    });

    it("formats decimal overs properly", () => {
      expect(formatDecimalOvers(10.2)).toBe("10.2");
      expect(formatDecimalOvers(4)).toBe("4.0");
      expect(formatDecimalOvers(0)).toBe("0.0");
      expect(formatDecimalOvers(2.5)).toBe("2.5");
      expect(formatDecimalOvers(5.4)).toBe("5.4");
      expect(formatDecimalOvers(8.4)).toBe("8.4");
      expect(formatDecimalOvers(11.3)).toBe("11.3");
      expect(formatDecimalOvers(14.2)).toBe("14.2");
      expect(formatDecimalOvers(17.1)).toBe("17.1");
    });

    it("handles floating point precision drift in decimal overs", () => {
      expect(formatDecimalOvers(1.2000000000000004)).toBe("1.2");
      expect(formatDecimalOvers(2.1999999999999993)).toBe("2.2");
      expect(formatDecimalOvers(2.510000000000001)).toBe("2.5");
      expect(formatDecimalOvers(null)).toBe("0.0");
      expect(formatDecimalOvers(undefined)).toBe("0.0");
      expect(formatDecimalOvers(NaN)).toBe("0.0");
    });

    it("formats bowler overs and economy across engine columns", () => {
      const b1 = { balls_bowled: 24, overs_bowled: 0, runs_conceded: 26 };
      expect(formatBowlerOvers(b1)).toBe("4.0");
      expect(bowlerEconomy(b1)).toBe("6.50");

      const b2 = { balls_bowled: 0, overs_bowled: 4.0, runs_conceded: 26 };
      expect(formatBowlerOvers(b2)).toBe("4.0");
      expect(bowlerEconomy(b2)).toBe("6.50");

      const b3 = { balls_bowled: 21, overs_bowled: 0, runs_conceded: 21 };
      expect(formatBowlerOvers(b3)).toBe("3.3");
      expect(bowlerEconomy(b3)).toBe("6.00");
    });

    it("formats Fall of Wickets overs properly via formatFowOvers", () => {
      expect(formatFowOvers(2.5)).toBe("2.5");
      expect(formatFowOvers(8.4)).toBe("8.4");
      expect(formatFowOvers(14.2)).toBe("14.2");
    });
  });

  describe("topBatters & topBowlers", () => {
    it("returns top batters sorted by runs scored", () => {
      const innings: Innings = {
        id: "inn1",
        match_id: "m1",
        team_id: "t1",
        innings_number: 1,
        total_runs: 99,
        total_wickets: 1,
        total_balls: 60,
        total_overs: 10,
        is_completed: false,
        extras_total: 0,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        extras_penalties: 0,
        batting_performances: [
          {
            id: "b1",
            match_id: "m1",
            innings_id: "inn1",
            user_id: "u1",
            runs_scored: 24,
            balls_faced: 18,
            fours: 2,
            sixes: 1,
            is_out: true,
          },
          {
            id: "b2",
            match_id: "m1",
            innings_id: "inn1",
            user_id: "u2",
            runs_scored: 75,
            balls_faced: 42,
            fours: 8,
            sixes: 3,
            is_out: false,
          },
          {
            id: "b3",
            match_id: "m1",
            innings_id: "inn1",
            user_id: "u3",
            runs_scored: 0,
            balls_faced: 0,
            fours: 0,
            sixes: 0,
            is_out: false,
          },
        ],
      };

      const top = topBatters(innings, 2);
      expect(top).toHaveLength(2);
      expect(top[0]?.runs_scored).toBe(75);
      expect(top[1]?.runs_scored).toBe(24);
    });

    it("returns top bowlers sorted by wickets desc then runs asc", () => {
      const bowlingPerf1: BowlingPerformance = {
        id: "bw1",
        match_id: "m1",
        innings_id: "inn2",
        user_id: "ub1",
        overs_bowled: 4,
        balls_bowled: 24,
        runs_conceded: 28,
        wickets_taken: 2,
        maidens: 0,
        wides: 1,
        no_balls: 0,
      };

      const bowlingPerf2: BowlingPerformance = {
        id: "bw2",
        match_id: "m1",
        innings_id: "inn2",
        user_id: "ub2",
        overs_bowled: 4,
        balls_bowled: 24,
        runs_conceded: 20,
        wickets_taken: 2,
        maidens: 1,
        wides: 0,
        no_balls: 0,
      };

      const bowlingPerf3: BowlingPerformance = {
        id: "bw3",
        match_id: "m1",
        innings_id: "inn2",
        user_id: "ub3",
        overs_bowled: 4,
        balls_bowled: 24,
        runs_conceded: 18,
        wickets_taken: 3,
        maidens: 0,
        wides: 0,
        no_balls: 0,
      };

      const innings: Innings = {
        id: "inn2",
        match_id: "m1",
        team_id: "t2",
        innings_number: 2,
        total_runs: 66,
        total_wickets: 7,
        total_balls: 72,
        total_overs: 12,
        is_completed: false,
        extras_total: 1,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 1,
        extras_no_balls: 0,
        extras_penalties: 0,
        bowling_performances: [bowlingPerf1, bowlingPerf2, bowlingPerf3],
      };

      // Whoever bowled in the innings, best first.
      const top = topBowlers(innings, 3);
      expect(top).toHaveLength(3);
      expect(top[0]?.wickets_taken).toBe(3); // ub3 (3 wickets)
      expect(top[1]?.user_id).toBe("ub2"); // ub2 (2 wickets, 20 runs conceded)
      expect(top[2]?.user_id).toBe("ub1"); // ub1 (2 wickets, 28 runs conceded)
    });

    it("has no bowlers for an innings not played", () => {
      expect(topBowlers(undefined)).toEqual([]);
    });

    it("retrieves inningsForTeam", () => {
      const inn1 = {
        id: "i1",
        match_id: "m1",
        team_id: "t1",
        innings_number: 1,
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        total_overs: 0,
        is_completed: false,
        extras_total: 0,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        extras_penalties: 0,
      } as Innings;

      const inn2 = {
        id: "i2",
        match_id: "m1",
        team_id: "t2",
        innings_number: 2,
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        total_overs: 0,
        is_completed: false,
        extras_total: 0,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        extras_penalties: 0,
      } as Innings;

      const match = makeMatch({ innings: [inn1, inn2] });

      expect(inningsForTeam(match, "t1")?.id).toBe("i1");
    });
  });

  describe("inningsBalls", () => {
    it("returns 0 for null or empty innings", () => {
      expect(inningsBalls(null)).toBe(0);
      expect(inningsBalls(undefined)).toBe(0);
      expect(inningsBalls({ total_balls: 0, total_overs: 0 })).toBe(0);
    });

    it("prefers total_balls when present and positive", () => {
      expect(inningsBalls({ total_balls: 82, total_overs: 13.4 })).toBe(82);
    });

    it("falls back to ballsFromOvers when total_balls is missing", () => {
      expect(inningsBalls({ total_balls: 0, total_overs: 13.4 })).toBe(82);
      expect(inningsBalls({ total_balls: 0, total_overs: 20.0 })).toBe(120);
    });
  });

  describe("ballsRemaining", () => {
    it("calculates discrete remaining balls in a 20-over match without floating-point errors", () => {
      // User's exact scenario: 13.4 overs bowled (82 balls) in a 20-over match -> 38 balls remaining
      const ballsBowled = ballsFromOvers(13.4); // 82
      expect(ballsRemaining(20, ballsBowled)).toBe(38);
      // Ensures it is strictly an integer and NOT 39.599999999999994
      expect(Number.isInteger(ballsRemaining(20, ballsBowled))).toBe(true);
    });

    it("handles the final over and boundary conditions", () => {
      expect(ballsRemaining(20, 119)).toBe(1);
      expect(ballsRemaining(20, 120)).toBe(0);
      expect(ballsRemaining(20, 125)).toBe(0); // Clamped at 0
    });

    it("handles 50-over match calculations", () => {
      expect(ballsRemaining(50, 299)).toBe(1);
      expect(ballsRemaining(50, 0)).toBe(300);
    });
  });

  describe("runRate", () => {
    it("returns 0.00 when 0 balls have been bowled", () => {
      expect(runRate(0, 0)).toBe("0.00");
      expect(runRate(10, 0)).toBe("0.00");
      expect(runRate(null, null)).toBe("0.00");
    });

    it("calculates accurate run rates per 6 legal balls", () => {
      expect(runRate(60, 36)).toBe("10.00"); // 6.0 overs
      expect(runRate(111, 82)).toBe("8.12"); // 13.4 overs
      expect(runRate(1, 1)).toBe("6.00");
    });
  });

  describe("requiredRunRate", () => {
    it("returns dash when no balls remain", () => {
      expect(requiredRunRate(10, 0)).toBe("—");
      expect(requiredRunRate(0, 0)).toBe("—");
    });

    it("calculates accurate required run rates", () => {
      // 39 runs from 38 balls -> (39 * 6) / 38 = 6.1578... -> "6.16"
      expect(requiredRunRate(39, 38)).toBe("6.16");
      expect(requiredRunRate(36, 36)).toBe("6.00");
      expect(requiredRunRate(0, 38)).toBe("0.00");
    });
  });

  describe("calculatePlayerOfTheMatch & rankPlayersByImpact", () => {
    it("returns null/empty when match has no player performances", () => {
      const match = makeMatch({ innings: [] });
      expect(calculatePlayerOfTheMatch(match)).toBeNull();
      expect(rankPlayersByImpact(match)).toEqual([]);
    });

    it("ranks a standout batter as Player of the Match", () => {
      const match = makeMatch({
        winning_team_id: "t1",
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t1",
            total_runs: 180,
            total_wickets: 3,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [
              {
                id: "bp-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-virat",
                runs_scored: 85,
                balls_faced: 48,
                fours: 8,
                sixes: 4,
                is_out: false,
                user: { id: "u-virat", full_name: "Virat Kohli" },
              },
              {
                id: "bp-2",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-kl",
                runs_scored: 24,
                balls_faced: 20,
                fours: 2,
                sixes: 0,
                is_out: true,
                user: { id: "u-kl", full_name: "KL Rahul" },
              },
            ],
            bowling_performances: [],
          },
        ],
      });

      const potm = calculatePlayerOfTheMatch(match);
      expect(potm).not.toBeNull();
      expect(potm?.playerId).toBe("u-virat");
      expect(potm?.playerName).toBe("Virat Kohli");
      expect(potm?.totalPoints).toBeGreaterThan(100);
      expect(potm?.summary).toContain("85* (48b)");
    });

    it("computes economy bonus on balls, not decimal-notation overs", () => {
      // 3.5 in cricket notation = 23 balls; 19 runs => econ 4.96 (< 5 => +15).
      // Dividing by the notation (19/3.5 = 5.43) would wrongly award +8.
      const match = makeMatch({
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t1",
            total_runs: 120,
            total_wickets: 5,
            total_balls: 110,
            total_overs: 18.2,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [],
            bowling_performances: [
              {
                id: "bowl-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-econ",
                overs_bowled: 3.5,
                balls_bowled: 0,
                runs_conceded: 19,
                wickets_taken: 0,
                maidens: 0,
                wides: 0,
                no_balls: 0,
                user: { id: "u-econ", full_name: "Economy Bowler" },
              },
            ],
          },
        ],
      });

      const ranked = rankPlayersByImpact(match);
      expect(ranked[0]?.breakdown.bowling).toBe(15);
    });

    it("ranks a match-winning bowler with 4 wickets higher than a modest batter", () => {
      const match = makeMatch({
        winning_team_id: "t2",
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t1",
            total_runs: 120,
            total_wickets: 10,
            total_balls: 110,
            total_overs: 18.2,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [
              {
                id: "bp-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-batter",
                runs_scored: 42,
                balls_faced: 35,
                fours: 3,
                sixes: 1,
                is_out: true,
                user: { id: "u-batter", full_name: "Good Batter" },
              },
            ],
            bowling_performances: [
              {
                id: "bowl-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-bumrah",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 16,
                wickets_taken: 4,
                maidens: 1,
                wides: 0,
                no_balls: 0,
                user: { id: "u-bumrah", full_name: "Jasprit Bumrah" },
              },
            ],
          },
        ],
      });

      const potm = calculatePlayerOfTheMatch(match);
      expect(potm?.playerId).toBe("u-bumrah");
      expect(potm?.playerName).toBe("Jasprit Bumrah");
      expect(potm?.breakdown.bowling).toBeGreaterThanOrEqual(120);
      expect(potm?.summary).toContain("4/16 (4.0 ov)");
    });

    it("combines batting and bowling for an all-round performance", () => {
      const match = makeMatch({
        winning_team_id: "t1",
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t1",
            total_runs: 160,
            total_wickets: 6,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [
              {
                id: "bp-hardik",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-hardik",
                runs_scored: 45,
                balls_faced: 25,
                fours: 4,
                sixes: 2,
                is_out: false,
                user: { id: "u-hardik", full_name: "Hardik Pandya" },
              },
            ],
            bowling_performances: [],
          },
          {
            id: "inn-2",
            match_id: "m1",
            innings_number: 2,
            team_id: "t2",
            total_runs: 140,
            total_wickets: 8,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [],
            bowling_performances: [
              {
                id: "bowl-hardik",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-hardik",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 24,
                wickets_taken: 3,
                maidens: 0,
                wides: 0,
                no_balls: 0,
                user: { id: "u-hardik", full_name: "Hardik Pandya" },
              },
            ],
          },
        ],
      });

      const potm = calculatePlayerOfTheMatch(match);
      expect(potm?.playerId).toBe("u-hardik");
      expect(potm?.breakdown.batting).toBeGreaterThan(45);
      expect(potm?.breakdown.bowling).toBeGreaterThan(75);
      expect(potm?.summary).toContain("45* (25b)");
      expect(potm?.summary).toContain("3/24");
    });

    it("awards fielding points for catches in fall_of_wickets", () => {
      const match = makeMatch({
        winning_team_id: "t1",
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t2",
            total_runs: 130,
            total_wickets: 5,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            fall_of_wickets: [
              {
                id: "fow-1",
                match_id: "m1",
                innings_id: "inn-1",
                wicket_number: 1,
                runs_at_fall: 10,
                overs_at_fall: 1.2,
                batsman_out_id: "u-out",
                fielder_id: "u-jadeja",
                dismissal_type: "caught",
                fielder: { id: "u-jadeja", full_name: "Ravindra Jadeja" },
              },
              {
                id: "fow-2",
                match_id: "m1",
                innings_id: "inn-1",
                wicket_number: 2,
                runs_at_fall: 25,
                overs_at_fall: 3.4,
                batsman_out_id: "u-out2",
                fielder_id: "u-jadeja",
                dismissal_type: "caught",
                fielder: { id: "u-jadeja", full_name: "Ravindra Jadeja" },
              },
            ],
            batting_performances: [],
            bowling_performances: [],
          },
        ],
      });

      const ranked = rankPlayersByImpact(match);
      const jadeja = ranked.find((p) => p.playerId === "u-jadeja");
      expect(jadeja).toBeDefined();
      expect(jadeja?.breakdown.fielding).toBe(20); // 2 catches * 10
      expect(jadeja?.stats.catches).toBe(2);
    });
  });

  describe("calculateSuperstars", () => {
    it("returns empty superstar team if match has no performances", () => {
      const match = makeMatch({
        innings: [],
      });
      const team = calculateSuperstars(match);
      expect(team.superstars).toHaveLength(0);
      expect(team.captain).toBeNull();
      expect(team.viceCaptain).toBeNull();
      expect(team.team1Count).toBe(0);
      expect(team.team2Count).toBe(0);
    });

    it("selects top 11 players across both teams, assigning Captain (1st) and Vice-Captain (2nd)", () => {
      const match = makeMatch({
        team1_id: "t1",
        team2_id: "t2",
        winning_team_id: "t1",
        innings: [
          {
            id: "inn-1",
            match_id: "m1",
            innings_number: 1,
            team_id: "t1",
            total_runs: 180,
            total_wickets: 5,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [
              {
                id: "bp-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-bat1",
                runs_scored: 80,
                balls_faced: 45,
                fours: 8,
                sixes: 4,
                is_out: false,
                user: { id: "u-bat1", full_name: "Top Batter 1" },
              },
              {
                id: "bp-2",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-bat2",
                runs_scored: 50,
                balls_faced: 35,
                fours: 5,
                sixes: 1,
                is_out: true,
                user: { id: "u-bat2", full_name: "Batter 2" },
              },
              {
                id: "bp-3",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-allround1",
                runs_scored: 30,
                balls_faced: 18,
                fours: 3,
                sixes: 1,
                is_out: true,
                user: { id: "u-allround1", full_name: "All Rounder 1" },
              },
              {
                id: "bp-4",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-keeper1",
                runs_scored: 25,
                balls_faced: 15,
                fours: 2,
                sixes: 0,
                is_out: false,
                user: { id: "u-keeper1", full_name: "Keeper 1" },
              },
            ],
            bowling_performances: [
              {
                id: "bowl-t2-1",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-bowl-t2-1",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 22,
                wickets_taken: 3,
                maidens: 1,
                wides: 0,
                no_balls: 0,
                user: { id: "u-bowl-t2-1", full_name: "Opp Bowler 1" },
              },
              {
                id: "bowl-t2-2",
                match_id: "m1",
                innings_id: "inn-1",
                user_id: "u-bowl-t2-2",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 30,
                wickets_taken: 2,
                maidens: 0,
                wides: 0,
                no_balls: 0,
                user: { id: "u-bowl-t2-2", full_name: "Opp Bowler 2" },
              },
            ],
            fall_of_wickets: [
              {
                id: "fow-1",
                match_id: "m1",
                innings_id: "inn-1",
                wicket_number: 1,
                runs_at_fall: 90,
                overs_at_fall: 11.2,
                batsman_out_id: "u-bat2",
                fielder_id: "u-keeper2",
                dismissal_type: "stumped",
                fielder: { id: "u-keeper2", full_name: "Opp Keeper 2" },
              },
            ],
          },
          {
            id: "inn-2",
            match_id: "m1",
            innings_number: 2,
            team_id: "t2",
            total_runs: 160,
            total_wickets: 8,
            total_balls: 120,
            total_overs: 20,
            is_completed: true,
            extras_total: 0,
            extras_byes: 0,
            extras_leg_byes: 0,
            extras_wides: 0,
            extras_no_balls: 0,
            extras_penalties: 0,
            batting_performances: [
              {
                id: "bp-t2-1",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat1",
                runs_scored: 65,
                balls_faced: 40,
                fours: 6,
                sixes: 2,
                is_out: true,
                user: { id: "u-t2-bat1", full_name: "Opp Top Batter" },
              },
              {
                id: "bp-t2-2",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat2",
                runs_scored: 40,
                balls_faced: 30,
                fours: 4,
                sixes: 1,
                is_out: true,
                user: { id: "u-t2-bat2", full_name: "Opp Batter 2" },
              },
              {
                id: "bp-t2-3",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat3",
                runs_scored: 18,
                balls_faced: 14,
                fours: 1,
                sixes: 0,
                is_out: true,
                user: { id: "u-t2-bat3", full_name: "Opp Batter 3" },
              },
              {
                id: "bp-t2-4",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat4",
                runs_scored: 12,
                balls_faced: 10,
                fours: 1,
                sixes: 0,
                is_out: true,
                user: { id: "u-t2-bat4", full_name: "Opp Batter 4" },
              },
              {
                id: "bp-t2-5",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat5",
                runs_scored: 8,
                balls_faced: 6,
                fours: 0,
                sixes: 0,
                is_out: true,
                user: { id: "u-t2-bat5", full_name: "Opp Batter 5" },
              },
              {
                id: "bp-t2-6",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat6",
                runs_scored: 4,
                balls_faced: 4,
                fours: 0,
                sixes: 0,
                is_out: true,
                user: { id: "u-t2-bat6", full_name: "Opp Batter 6" },
              },
              {
                id: "bp-t2-7",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-t2-bat7",
                runs_scored: 2,
                balls_faced: 3,
                fours: 0,
                sixes: 0,
                is_out: true,
                user: { id: "u-t2-bat7", full_name: "Opp Batter 7" },
              },
            ],
            bowling_performances: [
              {
                id: "bowl-t1-1",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-allround1",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 24,
                wickets_taken: 3,
                maidens: 0,
                wides: 0,
                no_balls: 0,
                user: { id: "u-allround1", full_name: "All Rounder 1" },
              },
              {
                id: "bowl-t1-2",
                match_id: "m1",
                innings_id: "inn-2",
                user_id: "u-spin1",
                overs_bowled: 4,
                balls_bowled: 24,
                runs_conceded: 20,
                wickets_taken: 4,
                maidens: 1,
                wides: 0,
                no_balls: 0,
                user: { id: "u-spin1", full_name: "Spinner 1" },
              },
            ],
          },
        ],
      });

      const team = calculateSuperstars(match);

      // Max 11 players
      expect(team.superstars.length).toBeLessThanOrEqual(11);
      expect(team.superstars.length).toBeGreaterThanOrEqual(10);

      // Captain (rank 1) and Vice-Captain (rank 2)
      expect(team.captain).not.toBeNull();
      expect(team.captain?.rank).toBe(1);
      expect(team.captain?.isCaptain).toBe(true);

      expect(team.viceCaptain).not.toBeNull();
      expect(team.viceCaptain?.rank).toBe(2);
      expect(team.viceCaptain?.isViceCaptain).toBe(true);

      // Total points matches sum of superstars
      const sum = team.superstars.reduce((acc, p) => acc + p.totalPoints, 0);
      expect(team.totalPoints).toBe(sum);

      // Both teams are represented in team counts
      expect(team.team1Count).toBeGreaterThan(0);
      expect(team.team2Count).toBeGreaterThan(0);
      expect(team.team1Count + team.team2Count).toBe(team.superstars.length);

      // byRole grouping has players
      expect(team.byRole.bat.length + team.byRole.bowl.length + team.byRole.ar.length + team.byRole.wk.length).toBe(
        team.superstars.length,
      );

      // u-allround1 batted and took 3 wickets, should be AR
      const allRounder = team.superstars.find((p) => p.playerId === "u-allround1");
      expect(allRounder?.role).toBe("AR");

      // u-keeper2 has a stumping, should be WK
      const keeper = team.superstars.find((p) => p.playerId === "u-keeper2");
      if (keeper) {
        expect(keeper.role).toBe("WK");
      }
    });
  });

  describe("formatMatchResult", () => {
    it("prepends the winning team name when result_description starts with 'Won by'", () => {
      const result = formatMatchResult({
        result_description: "Won by 9 wickets",
        winning_team_id: "t2",
        team1_id: "t1",
        team2_id: "t2",
        team1: { id: "t1", name: "Royal Tigers" },
        team2: { id: "t2", name: "Coastal Kings" },
      });
      expect(result).toBe("Coastal Kings won by 9 wickets");
    });

    it("prepends team 1 when team 1 won by runs", () => {
      const result = formatMatchResult({
        result_description: "Won by 18 runs",
        winning_team_id: "t1",
        team1_id: "t1",
        team2_id: "t2",
        team1: { id: "t1", name: "Royal Tigers" },
        team2: { id: "t2", name: "Coastal Kings" },
      });
      expect(result).toBe("Royal Tigers won by 18 runs");
    });

    it("leaves description intact if team name is already present", () => {
      const result = formatMatchResult({
        result_description: "Royal Tigers won by 18 runs",
        winning_team_id: "t1",
        team1: { id: "t1", name: "Royal Tigers" },
        team2: { id: "t2", name: "Coastal Kings" },
      });
      expect(result).toBe("Royal Tigers won by 18 runs");
    });

    it("says the name the winner has now: the text is from when the match ended", () => {
      const said = (result_description: string, winning_team_id: string | null = "t1") =>
        formatMatchResult({
          result_description,
          winning_team_id,
          team1: { id: "t1", name: "Harbour Tigers" },
          team2: { id: "t2", name: "Coastal Kings" },
        });
      expect(said("Royal Tigers won by 18 runs")).toBe("Harbour Tigers won by 18 runs");
      expect(said("Royal Tigers won by an innings and 1 run")).toBe("Harbour Tigers won by an innings and 1 run");
      expect(said("Royal Tigers won by 3 wickets (Super Over)")).toBe("Harbour Tigers won by 3 wickets (Super Over)");
      expect(said("Match awarded to Royal Tigers: Walkover. They had won by 3 runs before")).toBe("Match awarded to Harbour Tigers: Walkover. They had won by 3 runs before");
      expect(said("Royal Tigers won by 18 runs. The Kings won by 2 runs in the replay")).toBe("Harbour Tigers won by 18 runs. The Kings won by 2 runs in the replay");
      expect(said("The Kings won by 2 runs", "t2")).toBe("Coastal Kings won by 2 runs");
      // Nobody won, or nobody knows who.
      expect(said("Match abandoned: Rain", null)).toBe("Match abandoned: Rain");
      expect(said("Royal Tigers won by 18 runs", null)).toBe("Royal Tigers won by 18 runs");
      expect(said("Royal Tigers won by 18 runs", "t3")).toBe("Royal Tigers won by 18 runs");
    });

    it("says a name once that reads like the words around it", () => {
      const said = (name: string, result_description: string) =>
        formatMatchResult({
          result_description,
          winning_team_id: "t1",
          team1: { id: "t1", name },
          team2: { id: "t2", name: "Coastal Kings" },
        });
      for (const [name, text] of [
        ["Group A: Lions", "Match awarded to Group A: Lions: Walkover"],
        ["We won by 5 XI", "We won by 5 XI won by 3 runs"],
        ["We won by 5 XI", "Match awarded to We won by 5 XI: Walkover"],
        ["Won by 3 XI", "Won by 3 XI won by 2 wickets"],
        ["Group A: Lions", "Group A: Lions won by an innings and 1 run"],
      ] as const) {
        expect(said(name, text)).toBe(text);
      }
    });

    it("preserves non-win result descriptions like ties and super overs", () => {
      expect(formatMatchResult({ result_description: "Match tied" })).toBe("Match tied");
      expect(formatMatchResult({ result_description: "Super Over in progress" })).toBe(
        "Super Over in progress",
      );
    });

    it("infers winning team from innings scores if winning_team_id is missing", () => {
      const result = formatMatchResult({
        result_description: "Won by 6 wickets",
        team1: { id: "t1", name: "Team Alpha" },
        team2: { id: "t2", name: "Team Beta" },
        innings: [
          { team_id: "t1", total_runs: 140, total_wickets: 8 },
          { team_id: "t2", total_runs: 144, total_wickets: 4 },
        ],
      });
      expect(result).toBe("Team Beta won by 6 wickets");
    });

    it("adds who goes on from a match that nobody won, as the organisers say", () => {
      const said = (through: PutThrough | null, more: Partial<MatchResultContext> = {}) =>
        formatMatchResult({
          status: "abandoned",
          result_description: "Match abandoned: Rain",
          team1: { id: "t1", name: "Royal Tigers" },
          team2: { id: "t2", name: "Coastal Kings" },
          through,
          ...more,
        });
      expect(said(null)).toBe("Match abandoned: Rain");
      expect(said({ team_ids: ["t2"], cup: false })).toBe("Match abandoned: Rain. Coastal Kings go through");
      const tied = { status: "completed", result_description: "Match tied." };
      expect(said({ team_ids: ["t1"], cup: true }, tied)).toBe("Match tied. Royal Tigers get the cup");
      expect(said({ team_ids: ["t1", "t2"], cup: true }, tied)).toBe("Match tied. The cup is shared");
      // How it ended comes first, always: a name in front is the winner's.
      expect(said({ team_ids: ["t2"], cup: false }, { result_description: null })).toBe("Abandoned. Coastal Kings go through");
      // It goes on, or was won, and the page has not read that nobody is put through now.
      expect(said({ team_ids: ["t2"], cup: false }, { status: "live", result_description: "Super Over in progress" })).toBe("Super Over in progress");
      expect(said({ team_ids: ["t2"], cup: false }, { winning_team_id: "t1", result_description: "Won by 1 run" })).toBe("Royal Tigers won by 1 run");
    });

    it("has a word or two for how a match ended that nobody won", () => {
      const end = (status: string, result_type: string | null = null) => endWithoutWinner({ status, result_type });
      expect([end("abandoned", "no_result"), end("completed", "tie"), end("completed", "draw"), end("completed", "no_result")]).toEqual(["Abandoned", "Tied", "Drawn", "No result"]);
      expect([end("completed", "win"), end("completed")]).toEqual([null, null]);
    });

    it("returns Match completed fallback when completed without description", () => {
      expect(formatMatchResult({ status: "completed", result_description: null })).toBe(
        "Match completed",
      );
    });
  });
});

describe("the chase and DLS revisions", () => {
  const first = makeInnings({
    total_runs: 160,
    total_balls: 120,
    is_completed: true,
  });
  const chase = makeInnings({
    id: "inn-2",
    team_id: "t2",
    innings_number: 2,
    total_runs: 40,
    total_balls: 36,
    target_runs: 161,
  });

  it("counts the match's overs without a revision", () => {
    const match = makeMatch({ innings: [first, chase] });
    expect(dlsRevisionFor(match, 2)).toBeNull();
    expect(inningsOvers(match, 2)).toBe(20);
    expect(chaseLine(match, chase, "Kings")).toBe(
      "Kings need 121 runs from 84 balls",
    );
  });

  it("counts the revised overs and names the DLS target", () => {
    const dls_revision = { innings_number: 2, target_runs: 98, overs: 12 };
    const match = makeMatch({
      innings: [first, { ...chase, target_runs: 98 }],
      dls_revision,
    });
    expect(dlsRevisionFor(match, 2)).toEqual(dls_revision);
    // The first innings keeps its overs.
    expect(dlsRevisionFor(match, 1)).toBeNull();
    expect(inningsOvers(match, 1)).toBe(20);
    expect(inningsOvers(match, 2)).toBe(12);
    expect(chaseLine(match, { ...chase, target_runs: 98 }, "Kings")).toBe(
      "Kings need 58 runs from 36 balls (DLS target 98)",
    );
  });

  it("counts a super over's one over, whatever the match's were", () => {
    const extra = { ...chase, innings_number: 4, total_runs: 4, total_balls: 2, target_runs: 12 };
    const match = makeMatch({ overs_per_innings: 3 });
    expect([2, 3, 4, 6].map((n) => inningsOvers(match, n))).toEqual([3, 1, 1, 1]);
    expect(chaseLine(match, extra, "Kings")).toBe("Kings need 8 runs from 4 balls");
    // With two innings a side these are innings of the match itself.
    const long = makeMatch({ overs_per_innings: 40, innings_per_side: 2 });
    expect([3, 4].map((n) => inningsOvers(long, n))).toEqual([40, 40]);
    expect(inningsOvers(makeMatch({ overs_per_innings: null, innings_per_side: 2 }), 4)).toBe(0);
  });

  it("does not call a target and overs set by hand DLS", () => {
    const dls_revision = {
      innings_number: 2,
      target_runs: 98,
      overs: 12,
      by_hand: true,
    };
    const match = makeMatch({
      innings: [first, { ...chase, target_runs: 98 }],
      dls_revision,
    });
    expect(inningsOvers(match, 2)).toBe(12);
    expect(chaseLine(match, { ...chase, target_runs: 98 }, "Kings")).toBe(
      "Kings need 58 runs from 36 balls (revised target 98)",
    );
  });

  it("has no line without a target or once it is reached", () => {
    const match = makeMatch();
    expect(chaseLine(match, first, "Tigers")).toBeNull();
    expect(
      chaseLine(match, { ...chase, total_runs: 161 }, "Kings"),
    ).toBeNull();
  });
});

describe("displayStatusOf", () => {
  const done = makeInnings({ total_runs: 150, total_balls: 120, is_completed: true });
  const chase = makeInnings({
    id: "inn-2",
    team_id: "t2",
    innings_number: 2,
    target_runs: 151,
  });

  it("calls the time between innings an innings break", () => {
    expect(displayStatusOf(makeMatch({ innings: [done, chase] }))).toBe(
      "innings_break",
    );
  });

  it("is live again from the chase's first ball, even a wide", () => {
    expect(
      displayStatusOf(
        makeMatch({ innings: [done, { ...chase, total_balls: 1, total_overs: 0.1 }] }),
      ),
    ).toBe("live");
    expect(
      displayStatusOf(makeMatch({ innings: [done, { ...chase, total_runs: 1 }] })),
    ).toBe("live");
  });

  it("leaves the first innings and other statuses alone", () => {
    expect(displayStatusOf(makeMatch({ innings: [makeInnings()] }))).toBe("live");
    expect(
      displayStatusOf(makeMatch({ status: "completed", innings: [done, chase] })),
    ).toBe("completed");
    expect(displayStatusOf(makeMatch({ status: "scheduled" }))).toBe("scheduled");
  });

  it("is awarded, not abandoned, once a side has it", () => {
    expect(displayStatusOf(makeMatch({ status: "abandoned", winning_team_id: "t1" }))).toBe("awarded");
    expect(displayStatusOf(makeMatch({ status: "abandoned", winning_team_id: null }))).toBe("abandoned");
    expect(formatStatus("awarded")).toBe("Awarded");
  });
});

describe("match format wording", () => {
  it("names a format only when the overs agree with it", () => {
    expect(namedFormat({ match_format: "T20", overs_per_innings: 20 })).toBe(
      "T20",
    );
    expect(namedFormat({ match_format: "ODI", overs_per_innings: 50 })).toBe(
      "ODI",
    );
    // A "T10" of 8 overs is not a T10.
    expect(namedFormat({ match_format: "T10", overs_per_innings: 8 })).toBeNull();
    expect(
      namedFormat({ match_format: "Custom", overs_per_innings: 8 }),
    ).toBeNull();
  });

  it("says the length alone when there is no name to give", () => {
    expect(
      matchFormatLabel({ match_format: "Custom", overs_per_innings: 8 }),
    ).toBe("8 overs");
    expect(matchFormatLabel({ match_format: "T10", overs_per_innings: 8 })).toBe(
      "8 overs",
    );
    expect(
      matchFormatLabel({ match_format: "T20", overs_per_innings: 20 }),
    ).toBe("T20 · 20 overs");
    expect(
      matchFormatLabel({ match_format: "T20", overs_per_innings: 20 }, "ov"),
    ).toBe("T20 · 20 ov");
  });

  it("gives a short name", () => {
    expect(matchFormatName({ match_format: "T20", overs_per_innings: 20 })).toBe(
      "T20",
    );
    expect(
      matchFormatName({ match_format: "Custom", overs_per_innings: 8 }),
    ).toBe("8 overs");
    expect(matchFormatName({ match_format: "Custom" })).toBe("Match");
  });

  it("says one over, as a first try of the app often has", () => {
    const one = { match_format: "Custom", overs_per_innings: 1 };
    expect(matchFormatLabel(one)).toBe("1 over");
    expect(matchFormatLabel(one, "ov")).toBe("1 ov");
    expect(matchFormatName(one)).toBe("1 over");
  });
});

describe("formatFowOvers", () => {
  it("writes the ball a wicket fell on, as the Balls tab does", async () => {
    const { formatFowOvers } = await import("./cricket");
    expect(formatFowOvers(5.2)).toBe("5.2");
    // 7 overs completed at the fall: the 7th over's last ball.
    expect(formatFowOvers(7)).toBe("6.6");
    expect(formatFowOvers(7, 8)).toBe("6.8");
    // The seventh ball of an over of eight.
    expect(formatFowOvers(3.7, 8)).toBe("3.7");
    expect(formatFowOvers(0)).toBe("0.0");
    expect(formatFowOvers(null)).toBe("0.0");
  });
});
