/*
 * Made-up clubs and players for the design reference. One consistent story:
 * a Summer League T20 where Hilltop Hawks are chasing Riverside's 168.
 */
import type * as React from "react";
import { CalendarDays, Home, Menu, Shield, Trophy } from "lucide-react";
import type { TabBarItem } from "~/components/ds/app-bar";
import type { BallKind } from "~/components/ds/ball";
import type { InningsRef, TeamRef } from "~/components/ds/score";
import type { StandingRow } from "~/components/ds/standings";
import type { InningsSummaryCard } from "~/components/matches/match-summary";
import type { ReportBatter, ReportBowler } from "~/lib/match-report";
import type { PlayerAward } from "~/lib/player-award";

/* A stand-in uploaded logo: a navy shield with a white monogram. */
export const SAMPLE_LOGO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 4 56 12v18c0 15-10 26-24 30C18 56 8 45 8 30V12z" fill="#23226A"/><text x="32" y="40" font-family="Arial" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">CC</text></svg>',
)}`;

/** A tall picture of nobody, to position. */
export const SAMPLE_PHOTO = {
  width: 900,
  height: 1200,
  url: `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200"><path fill="#9CC4E4" d="M0 0h900v760H0z"/><path fill="#5E9C64" d="M0 760h900v440H0z"/><path fill="#23226A" d="M230 1200V860c0-120 90-190 220-190s220 70 220 190v340z"/><circle cx="450" cy="470" r="150" fill="#C98F6B"/><path fill="#23226A" d="M295 440c0-110 70-175 155-175s155 65 155 175z"/><path fill="#17163F" d="M430 420h260v28H430z"/></svg>',
  )}`,
};

export const TEAMS = {
  riverside: { name: "Riverside Warriors", shortName: "RIV" },
  hilltop: { name: "Hilltop Hawks", shortName: "HIL" },
  bay: { name: "Bay Strikers", shortName: "BAY" },
  oldTown: { name: "Old Town CC", shortName: "OTC" },
  northfield: { name: "Northfield", shortName: "NOR" },
  eastside: { name: "Eastside Eagles", shortName: "EAS" },
} satisfies Record<string, TeamRef>;

export const LIVE = {
  competition: "Summer League · Match 12",
  format: "T20",
  first: {
    team: TEAMS.riverside,
    innings: { runs: 168, wickets: 6, overs: "20" },
  },
  second: {
    team: TEAMS.hilltop,
    innings: { runs: 142, wickets: 4, overs: "16.3" },
  },
  note: "Hilltop Hawks need 27 runs from 21 balls",
  target: "Target 169",
  rates: { current: "8.61", required: "7.71" },
} satisfies {
  competition: string;
  format: string;
  first: { team: TeamRef; innings: InningsRef };
  second: { team: TeamRef; innings: InningsRef };
  note: string;
  target: string;
  rates: { current: string; required: string };
};

export const THIS_OVER: { kind: BallKind; label: string }[] = [
  { kind: "run", label: "1" },
  { kind: "dot", label: "0" },
  { kind: "four", label: "4" },
];

export const LAST_OVER: { kind: BallKind; label: string }[] = [
  { kind: "run", label: "2" },
  { kind: "extra", label: "1wd" },
  { kind: "dot", label: "0" },
  { kind: "wicket", label: "W" },
  { kind: "six", label: "6" },
  { kind: "run", label: "1" },
  { kind: "extra", label: "2lb" },
];

export const CREASE = {
  striker: "Arjun Mehta",
  batters: [
    {
      name: "Arjun Mehta",
      runs: 58,
      balls: 41,
      fours: 5,
      sixes: 2,
      strikeRate: "141.5",
    },
    {
      name: "Kabir Shah",
      runs: 12,
      balls: 9,
      fours: 1,
      sixes: 0,
      strikeRate: "133.3",
    },
  ],
  bowler: {
    name: "Imran Qureshi",
    overs: "2.3",
    maidens: 0,
    runs: 19,
    wickets: 1,
    economy: "7.60",
  },
};

export const RESULT = {
  competition: "Summer League · Match 11",
  first: { team: TEAMS.bay, innings: { runs: 151, wickets: 8, overs: "20" } },
  second: {
    team: TEAMS.oldTown,
    innings: { runs: 152, wickets: 5, overs: "18.4" },
  },
  note: "Old Town CC won by 5 wickets (8 balls left)",
};

/** The tabs of a match, as they change with it. */
export const MATCH_TABS = [
  { value: "summary", label: "Summary" },
  { value: "scorecard", label: "Scorecard" },
  { value: "balls", label: "Balls" },
  { value: "stats", label: "Stats" },
  { value: "squads", label: "Squads" },
];
export const LIVE_MATCH_TABS = [
  { value: "summary", label: "Live" },
  ...MATCH_TABS.slice(1),
];
export const UPCOMING_MATCH_TABS = [
  { value: "summary", label: "Summary" },
  { value: "squads", label: "Squads" },
];

export const RESULT_AWARD: PlayerAward = {
  name: "Rohan Desai",
  avatarUrl: null,
  team: TEAMS.oldTown.name,
  batting: { runs: 74, balls: 48, fours: 7, sixes: 3, notOut: true },
  bowling: { wickets: 2, runs: 21, overs: "3.0", maidens: 0 },
};

const batter = (
  name: string,
  dismissal: string,
  runs: number,
  balls: number,
  fours: number,
  sixes: number,
  strikeRate: string,
): ReportBatter => ({
  name,
  userId: null,
  dismissal,
  dismissalShort: dismissal,
  detail: null,
  notOut: dismissal === "not out",
  runs,
  balls,
  fours,
  sixes,
  strikeRate,
});

const bowler = (
  name: string,
  overs: string,
  maidens: number,
  runs: number,
  wickets: number,
  economy: string,
): ReportBowler => ({
  name,
  userId: null,
  overs,
  maidens,
  runs,
  wickets,
  economy,
  dots: null,
  fours: null,
  sixes: null,
  wides: 0,
  noBalls: 0,
});

/** The two innings of `RESULT` by those who did most, as on Summary. */
export const RESULT_INNINGS: React.ComponentProps<
  typeof InningsSummaryCard
>[] = [
  {
    best: {
      team: { id: "bay", name: TEAMS.bay.name, short_name: "BAY" },
      inn: {
        score: "151/8",
        overs: "20.0",
        runRate: "7.55",
        extras: { total: 9, detail: "" },
      },
      which: null,
      won: false,
      extra: false,
      batters: [
        batter("Joshi Nair", "c Rao b Joshi", 52, 35, 5, 2, "148.6"),
        batter("Aryan Pillai", "b Sheikh", 34, 28, 3, 1, "121.4"),
        batter("Farhan Ali", "not out", 19, 14, 2, 0, "135.7"),
      ],
      bowlers: [
        bowler("Rohan Desai", "3.0", 0, 21, 2, "7.00"),
        bowler("Nikhil Joshi", "4.0", 0, 28, 2, "7.00"),
        bowler("Omar Sheikh", "4.0", 0, 35, 1, "8.75"),
      ],
    },
    stand: { runs: 62, balls: 44 },
  },
  {
    best: {
      team: { id: "oldTown", name: TEAMS.oldTown.name, short_name: "OTC" },
      inn: {
        score: "152/5",
        overs: "18.4",
        runRate: "8.14",
        extras: { total: 7, detail: "" },
      },
      which: null,
      won: true,
      extra: false,
      batters: [
        batter("Rohan Desai", "not out", 74, 48, 7, 3, "154.2"),
        batter("Sameer Rao", "c Pillai b Mehta", 31, 26, 3, 1, "119.2"),
        batter("Dev Kulkarni", "lbw b Khan", 22, 15, 2, 1, "146.7"),
      ],
      bowlers: [
        bowler("Qureshi Khan", "4.0", 0, 31, 2, "7.75"),
        bowler("Ishaan Mehta", "3.4", 0, 29, 1, "7.91"),
        bowler("Tariq Ansari", "4.0", 0, 33, 1, "8.25"),
      ],
    },
    stand: { runs: 71, balls: 48 },
  },
];

export const FIXTURE = {
  competition: "Summer League",
  stage: "Match 14",
  date: "Saturday 25 October",
  time: "9:30 am",
  home: TEAMS.northfield,
  away: TEAMS.eastside,
  venue: "Central Park Ground",
};

export const BATTING = {
  title: "Riverside Warriors innings",
  score: "168/6 (20 ov)",
  rows: [
    {
      name: "Rohan Iyer",
      dismissal: "c Mehta b Qureshi",
      runs: 34,
      balls: 26,
      fours: 4,
      sixes: 1,
      strikeRate: "130.8",
    },
    {
      name: "Sameer Khan",
      dismissal: "b Rao",
      runs: 8,
      balls: 10,
      fours: 1,
      sixes: 0,
      strikeRate: "80.0",
    },
    {
      name: "Aditya Joshi",
      dismissal: "lbw b Bhat",
      runs: 52,
      balls: 35,
      fours: 5,
      sixes: 2,
      strikeRate: "148.6",
    },
    {
      name: "Vikram Nair",
      dismissal: "run out (Sethi)",
      runs: 27,
      balls: 18,
      fours: 2,
      sixes: 1,
      strikeRate: "150.0",
    },
    {
      name: "Rahul Desai",
      dismissal: "c Shah b Qureshi",
      runs: 19,
      balls: 12,
      fours: 2,
      sixes: 1,
      strikeRate: "158.3",
    },
    {
      name: "Karthik Menon",
      dismissal: "st Sethi b Rao",
      runs: 6,
      balls: 6,
      fours: 0,
      sixes: 0,
      strikeRate: "100.0",
    },
    {
      name: "Yash Kulkarni",
      dismissal: "not out",
      notOut: true,
      runs: 9,
      balls: 7,
      fours: 1,
      sixes: 0,
      strikeRate: "128.6",
    },
    {
      name: "Om Prakash",
      dismissal: "not out",
      notOut: true,
      runs: 4,
      balls: 6,
      fours: 0,
      sixes: 0,
      strikeRate: "66.7",
    },
  ],
  extras: { total: 9, detail: "(b 1, lb 2, w 5, nb 1)" },
  total: { label: "168/6 (20 ov)", runRate: "8.40" },
  didNotBat: ["Tanmay Ghosh", "Ishaan Pillai", "Varun Saxena"],
};

/** BATTING with how the first two wickets fell, for the expandable card. */
export const BATTING_DETAIL = {
  ...BATTING,
  rows: BATTING.rows
    .map((r, i) =>
      i === 0
        ? {
            ...r,
            detail: {
              over: "6.2",
              headline: "Qureshi to Rohan Iyer",
              outcome: "Out, caught by Mehta",
              score: "52/1 · wicket 1",
            },
          }
        : i === 1
          ? {
              ...r,
              detail: {
                over: "8.5",
                headline: "Rao to Sameer Khan",
                outcome: "Out, bowled",
                score: "71/2 · wicket 2",
              },
            }
          : r,
    )
    .map((r) => ({ ...r, href: "#" })),
};

export const BOWLING = {
  title: "Hilltop Hawks bowling",
  rows: [
    {
      name: "Imran Qureshi",
      overs: "4",
      maidens: 0,
      runs: 31,
      wickets: 2,
      economy: "7.75",
    },
    {
      name: "Nikhil Rao",
      overs: "4",
      maidens: 0,
      runs: 28,
      wickets: 2,
      economy: "7.00",
    },
    {
      name: "Dhruv Bhat",
      overs: "4",
      maidens: 1,
      runs: 30,
      wickets: 1,
      economy: "7.50",
    },
    {
      name: "Arjun Mehta",
      overs: "4",
      maidens: 0,
      runs: 41,
      wickets: 0,
      economy: "10.25",
    },
    {
      name: "Kabir Shah",
      overs: "4",
      maidens: 0,
      runs: 35,
      wickets: 0,
      economy: "8.75",
    },
  ],
};

export const FALL_OF_WICKETS = [
  { score: "1-21", name: "Sameer Khan", over: "3.1" },
  { score: "2-63", name: "Rohan Iyer", over: "8.2" },
  { score: "3-104", name: "Vikram Nair", over: "12.4" },
  { score: "4-131", name: "Rahul Desai", over: "15.3" },
  { score: "5-140", name: "Karthik Menon", over: "16.4" },
  { score: "6-152", name: "Aditya Joshi", over: "18.1" },
];

export const STANDINGS: StandingRow[] = [
  {
    team: TEAMS.oldTown,
    played: 6,
    won: 5,
    lost: 1,
    noResult: 0,
    points: 10,
    netRunRate: "+1.204",
  },
  {
    team: TEAMS.riverside,
    played: 6,
    won: 4,
    lost: 2,
    noResult: 0,
    points: 8,
    netRunRate: "+0.655",
  },
  {
    team: TEAMS.hilltop,
    played: 6,
    won: 3,
    lost: 2,
    noResult: 1,
    points: 7,
    netRunRate: "+0.112",
  },
  {
    team: TEAMS.bay,
    played: 6,
    won: 3,
    lost: 3,
    noResult: 0,
    points: 6,
    netRunRate: "−0.087",
  },
  {
    team: TEAMS.northfield,
    played: 6,
    won: 2,
    lost: 4,
    noResult: 0,
    points: 4,
    netRunRate: "−0.540",
  },
  {
    team: TEAMS.eastside,
    played: 6,
    won: 0,
    lost: 5,
    noResult: 1,
    points: 1,
    netRunRate: "−1.390",
  },
];

export const PLAYER = {
  name: "Aditya Joshi",
  role: "Batter",
  detail: "Right-hand bat · Right-arm off break",
  team: TEAMS.riverside,
  stats: [
    { label: "Matches", value: "24" },
    { label: "Runs", value: "812" },
    { label: "Average", value: "38.7" },
    { label: "Strike rate", value: "139.4" },
    { label: "Highest", value: "88*" },
    { label: "50s", value: "6" },
    { label: "Wickets", value: "7" },
    { label: "Catches", value: "11" },
  ],
};

export const LIVE_2 = {
  competition: "Spring Cup",
  stage: "Semi-final",
  batting: {
    team: TEAMS.bay,
    innings: { runs: 96, wickets: 3, overs: "11.2" },
  },
  bowling: { team: TEAMS.northfield },
  note: "Bay Strikers chose to bat · Run rate 8.47",
};

/** Top performers under each side on the match page (like scorers). */
export const PERFORMERS = {
  first: ["Joshi 52 (35)", "Qureshi 2/31"],
  second: ["Mehta 58* (41)", "Desai 1/24"],
};

/** Percentile among Summer League batters (100 = best), with the figure. */
export const PLAYER_METERS = [
  { label: "Runs", value: 91, display: "812" },
  { label: "Strike rate", value: 82, display: "139.4" },
  { label: "Average", value: 76, display: "38.7" },
  { label: "Balls per boundary", value: 64, display: "6.1" },
];

/** The phone tab bar: Home is the current tab in the examples. */
export const TAB_BAR_ITEMS: TabBarItem[] = [
  { href: "#screens", label: "Home", icon: Home, active: true },
  { href: "#screens", label: "Matches", icon: CalendarDays },
  { href: "#screens", label: "Clubs", icon: Shield },
  { href: "#screens", label: "Tournaments", icon: Trophy },
  { href: "#screens", label: "More", icon: Menu },
];
