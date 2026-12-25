/**
 * What the gallery draws: the demo match, and the same match with
 * everything that is hard on a layout. A look has to stand all of them:
 *
 * - `normal`: the demo match.
 * - `long`: names as long as they can be typed (a team 60 letters, a code
 *   5), three-figure scores, an over of ten deliveries, cards with eleven
 *   batters and eight bowlers, and both sides in pale colours. The figures
 *   do not add up: only their width counts.
 * - `alone`: the last batter bats on alone.
 * - `photos`: every player with a photo, both sides with a crest and in
 *   near enough the same dark blue, sponsors with a logo (all drawn here:
 *   no real faces or marks).
 * - `bare`: a match made in half a minute: no tournament, ground, colours,
 *   codes or umpires, short names, and nothing scored yet.
 */

import {
  DEMO_BREAK_STATE,
  DEMO_CAREER,
  DEMO_FIRST_INNINGS_STATE,
  DEMO_MATCH_DETAILS,
  DEMO_MATCH_STATE,
  DEMO_PRE_STATE,
  DEMO_RESULT_MATCH,
  DEMO_RESULT_STATE,
  DEMO_SNAPSHOTS,
} from "~/app/overlay/[matchId]/demo-data";
import type { Innings, Match, MatchTeam } from "~/lib/match-types";
import type { PlayerProfile } from "../overlay-data";
import type { LiveMatchState, OverlaySnapshots, SponsorItem } from "../types";

export const GALLERY_STATES = ["pre", "first", "live", "break", "result"] as const;
export type GalleryState = (typeof GALLERY_STATES)[number];

export const GALLERY_DATA = ["normal", "long", "alone", "photos", "bare"] as const;
export type GalleryData = (typeof GALLERY_DATA)[number];

export interface GalleryMatch {
  state: LiveMatchState;
  match: Match;
  snapshots: OverlaySnapshots;
  sponsors: SponsorItem[];
  career: PlayerProfile;
}

const STATES: Record<GalleryState, LiveMatchState> = {
  pre: DEMO_PRE_STATE,
  first: DEMO_FIRST_INNINGS_STATE,
  live: DEMO_MATCH_STATE,
  break: DEMO_BREAK_STATE,
  result: DEMO_RESULT_STATE,
};

const SPONSORS: SponsorItem[] = [
  { id: "s1", name: "Northfield Builders", tagline: "Building since 1972" },
  { id: "s2", name: "Corner Bakery" },
  { id: "s3", name: "Vale Motors", tagline: "New and used" },
  { id: "s4", name: "Park Road Pharmacy" },
  { id: "s5", name: "Lane & Sons", tagline: "Sports goods" },
];

/** Every text in `value` changed by `change`, whatever holds it. */
function eachText<T>(value: T, change: (text: string) => string): T {
  if (typeof value === "string") return change(value) as T;
  if (Array.isArray(value)) return value.map((v) => eachText(v, change)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, eachText(v, change)]),
    ) as T;
  }
  return value;
}

/** `texts` put in place of the demo's names, also inside a sentence. */
const renaming = (texts: Record<string, string>) => {
  const all = Object.entries(texts).sort((a, b) => b[0].length - a[0].length);
  // Ids hold the demo's names too ("demo-hawks-p3"): they stay.
  return (text: string) =>
    text.startsWith("demo-") ? text : all.reduce((t, [from, to]) => t.split(from).join(to), text);
};

const LONG = renaming({
  "Riverside Rangers": "Metropolitan Corporation Employees Recreation Sports Club",
  "Harbour Hawks": "Harbourside Wanderers Veterans Second Eleven",
  RIV: "MCEWM",
  HAW: "HWVMM",
  "Metro T20 League": "Metropolitan Corporate Premier League Season Twelve",
  "Victoria Park, Northfield": "Doctor Ambrose Whitfield Memorial Municipal Ground, Northfield East",
  "Hillside Recreation Ground": "Hillside and Valley Road Recreation Ground, Pitch Number Two",
  "Hillside Comets": "Hillside and Valley Road Comets Cricket Club",
  "Eastgate Owls": "Eastgate Grammar School Old Boys Association",
  "Arjun Mehta": "Maximiliano Featherstonehaugh-Worthington",
  "Sam Whitfield": "Bartholomew Montgomery Castlereagh",
  "Leo Fernandes": "Wilhelmina Oberammergauer-Schmidt",
  "Nikhil Rao": "Ramasubramaniam",
  "Tom Ashby": "Christopherson Abernathy-Wetherington",
  "Ravi Iyer": "Guillermina Santamaria Villavicencio",
  "Ben Carter": "Alexandrina Hohenzollern-Sigmaringen",
  "Ethan Brooks": "Venkataramanujan Krishnamoorthy",
  "Kabir Shah": "Theodosius Constantinopolous",
  "Noah Pereira": "Evangelina Chrysostomou-Pemberton",
  "Rohan Desai": "Emmanuelle Vandenbroucke-Lefebvre",
  "Callum Price": "Oluwaseunfunmi Adebayo-Ogunleye",
  "Imran Qureshi": "Balasubramanian Padmanabhan",
  "Ryan Moss": "Konstantinos Papadimitropoulos",
  "Faisal Khan": "Montgomery Wolfeschlegelstein",
  "Jay Patel": "Nathaniel Ravenscroft-Ellingworth",
  "Northfield Builders": "Northfield and Sons Building Merchants",
  "Building since 1972": "Everything for the house, open every day of the week",
});

/** White and a pale yellow; two dark blues. */
const PALE: LiveMatchState["team_colors"] = {
  team1: { primary: "#ffffff", secondary: "#1f2937" },
  team2: { primary: "#fde68a", secondary: "#7c2d12" },
};
const DARK: LiveMatchState["team_colors"] = {
  team1: { primary: "#0b1533", secondary: "#facc15" },
  team2: { primary: "#111c44", secondary: "#e5e7eb" },
};

const LONG_FIGURES: Partial<LiveMatchState> = {
  total_runs: 318,
  total_wickets: 9,
  total_balls: 292,
  total_overs: 48.4,
  overs_per_innings: 50,
  current_over: 48,
  current_ball: 4,
  striker_runs: 148,
  striker_balls: 102,
  striker_fours: 14,
  striker_sixes: 11,
  non_striker_runs: 104,
  non_striker_balls: 118,
  bowler_balls: 58,
  bowler_runs: 104,
  bowler_wickets: 5,
  bowler_maidens: 1,
  partnership_runs: 124,
  partnership_balls: 108,
  this_over_balls: "1 wd nb4 W 6 lb4 4 wd5 b2 1",
  this_over_runs: 27,
  current_run_rate: 6.53,
  // Everything the score bar can say besides, at once.
  free_hit: true,
  powerplay: { end_over: 50 },
};

/** A chase of 345 with eight balls left, or a first innings (no target). */
const longState = (state: LiveMatchState): LiveMatchState => {
  const told = { ...eachText(state, LONG), team_colors: PALE };
  if (!state.striker_name) {
    return state.target_runs ? { ...told, target_runs: 345, runs_needed: 345, balls_remaining: 300, required_run_rate: 6.9 } : told;
  }
  return {
    ...told,
    ...LONG_FIGURES,
    ...(state.target_runs ? { target_runs: 345, runs_needed: 27, balls_remaining: 8, required_run_rate: 20.25 } : {}),
  };
};

/** Those who waited have been in before the two at the crease, and three more have bowled. */
function fullCard(inn: Innings, match: Match): Innings {
  const { batting_performances: bat = [], bowling_performances: bowl = [], fall_of_wickets: fell = [], partnerships: stands = [] } = inn;
  const squads = [match.team1, match.team2].map((t) => t?.team_players ?? []);
  const side = squads.findIndex((squad) => squad.some((p) => p.user_id === bat[0]?.user_id));
  const rest = (of: number, done: Array<{ user_id: string }>) => squads[of]!.filter((p) => !done.some((d) => d.user_id === p.user_id));
  const out = bat.filter((b) => b.is_out);
  const late = rest(side, bat).map((p, i) => ({ ...out[i]!, id: `late-${p.id}`, user_id: p.user_id, user: p.user }));
  const bowlers = rest(1 - side, bowl).slice(0, 8 - bowl.length).map((p) => ({ ...bowl[1]!, id: `late-${p.id}`, user_id: p.user_id, user: p.user }));
  const wicket = (i: number) => fell.length + i + 1;
  return {
    ...inn,
    total_wickets: fell.length + late.length,
    batting_performances: [...out, ...late, ...bat.filter((b) => !b.is_out)].map((b, i) => ({ ...b, batting_position: i + 1 })),
    bowling_performances: [...bowl, ...bowlers],
    fall_of_wickets: [...fell, ...late.map((b, i) => ({ ...fell[i]!, id: b.id, wicket_number: wicket(i), runs_at_fall: 180 + 30 * i, overs_at_fall: 24 + 6 * i, batsman_out_id: b.user_id, batsman: b.user }))],
    partnerships: [
      ...stands.slice(0, fell.length),
      ...late.map((b, i) => ({ ...stands[i]!, batsman1_id: b.user_id, batsman2_id: bat.find((x) => !x.is_out)!.user_id, wicket_number: wicket(i) })),
      ...stands.slice(fell.length),
    ],
  };
}

const longMatch = (match: Match): Match => {
  const told = eachText(match, LONG);
  return {
    ...told,
    innings: told.innings?.map((played) => fullCard(played, told)).map((inn) => ({
      ...inn,
      total_runs: 318 + inn.innings_number,
      batting_performances: inn.batting_performances?.map((b, i) => (i < 2 ? { ...b, runs_scored: 148 - i * 44, balls_faced: 102 + i * 16, fours: 14, sixes: 11 } : b)),
      bowling_performances: inn.bowling_performances?.map((b, i) => (i === 0 ? { ...b, runs_conceded: 104, balls_bowled: 58, wickets_taken: 5 } : b)),
    })),
  };
};

const svg = (body: string, w = 200, h = 200) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`)}`;

/** A drawn head and shoulders: nobody's face. */
const face = (n: number) => {
  const skin = ["#e8b48c", "#c68642", "#8d5524", "#f1c9a5", "#a9713f"][n % 5]!;
  const hair = ["#1c1512", "#3b2a1e", "#5a3a22", "#101010"][n % 4]!;
  const shirt = ["#12507a", "#7a1f2b", "#24613c", "#4d3a86", "#8a5a12"][n % 5]!;
  return svg(
    `<rect width="200" height="200" fill="#b9c6cf"/><path d="M24 200c0-44 34-62 76-62s76 18 76 62z" fill="${shirt}"/><rect x="84" y="112" width="32" height="40" fill="${skin}"/><ellipse cx="100" cy="84" rx="40" ry="48" fill="${skin}"/><path d="M58 82c-4-40 20-56 42-56s46 14 42 56c-6-18-16-28-42-28s-36 10-42 28z" fill="${hair}"/><circle cx="86" cy="86" r="4" fill="#222"/><circle cx="114" cy="86" r="4" fill="#222"/><path d="M86 108q14 10 28 0" stroke="#6b3a2a" stroke-width="4" fill="none"/>`,
  );
};

const crest = (letter: string, a: string, b: string) =>
  svg(
    `<path d="M100 8l80 26v62c0 50-34 80-80 96C54 176 20 146 20 96V34z" fill="${a}" stroke="${b}" stroke-width="10"/><path d="M40 96h120v24H40z" fill="${b}"/><text x="100" y="82" font-family="Arial" font-weight="700" font-size="58" text-anchor="middle" fill="${b}">${letter}</text>`,
  );

/** A wide mark and a tall one: both have to fit a sponsor's place. */
const MARKS = [
  svg(`<rect width="420" height="120" rx="14" fill="#0b4f6c"/><text x="210" y="80" font-family="Arial" font-weight="700" font-size="58" text-anchor="middle" fill="#fff">NORTHFIELD</text>`, 420, 120),
  svg(`<circle cx="100" cy="100" r="92" fill="#c8453b"/><text x="100" y="126" font-family="Arial" font-weight="700" font-size="76" text-anchor="middle" fill="#fff">CB</text>`),
  svg(`<path d="M10 150L100 20l90 130z" fill="#1d6b45"/><text x="100" y="138" font-family="Arial" font-weight="700" font-size="44" text-anchor="middle" fill="#fff">VM</text>`),
];

const withPhotos = (match: Match): Match => {
  const side = (t: MatchTeam | null | undefined, logo: string, from: number) =>
    t && {
      ...t,
      logo_url: logo,
      team_players: t.team_players?.map((p, i) => ({ ...p, user: p.user && { ...p.user, avatar_url: face(from + i) } })),
    };
  const next: Match = {
    ...match,
    team1: side(match.team1, crest("R", "#0f766e", "#f8fafc"), 0) as Match["team1"],
    team2: side(match.team2, crest("H", "#b91c1c", "#fde68a"), 11) as Match["team2"],
  };
  const best = next.player_of_the_match;
  return best ? { ...next, player_of_the_match: { ...best, avatar_url: face(14) } } : next;
};

/** Nobody took the time to say more than who plays. */
const BARE_NAMES = renaming({
  "Riverside Rangers": "Reds",
  "Harbour Hawks": "Blues",
  "Arjun Mehta": "Raj",
  "Sam Whitfield": "Al",
  "Leo Fernandes": "Jo",
  "Nikhil Rao": "Bo",
  "Tom Ashby": "Ed",
  "Ravi Iyer": "Ty",
  "Ben Carter": "Li",
});

const bareState = (state: LiveMatchState): LiveMatchState => {
  const told = eachText(state, BARE_NAMES);
  const quiet: LiveMatchState = {
    ...told,
    title: "Reds v Blues",
    tournament_name: null,
    venue: null,
    match_format: "Custom",
    umpire1_name: null,
    umpire2_name: null,
    toss_winner_team_id: null,
    toss_decision: null,
    team1_short_name: null,
    team2_short_name: null,
    batting_team_short_name: null,
    bowling_team_short_name: null,
    team_colors: null,
    powerplay: null,
    last_wicket: null,
  };
  if (!state.striker_name || state.status !== "live") return quiet;
  // The first ball is still to come.
  return {
    ...quiet,
    total_runs: 0,
    total_wickets: 0,
    total_balls: 0,
    total_overs: 0,
    current_over: 0,
    current_ball: 0,
    extras_total: 0,
    striker_runs: 0,
    striker_balls: 0,
    striker_fours: 0,
    striker_sixes: 0,
    non_striker_runs: 0,
    non_striker_balls: 0,
    non_striker_fours: 0,
    non_striker_sixes: 0,
    bowler_balls: 0,
    bowler_runs: 0,
    bowler_wickets: 0,
    bowler_maidens: 0,
    partnership_runs: 0,
    partnership_balls: 0,
    this_over_balls: "",
    this_over_runs: 0,
    current_run_rate: 0,
    ...(state.target_runs ? { runs_needed: state.target_runs, balls_remaining: 120, required_run_rate: 7.85 } : {}),
  };
};

/** An innings that waits for its first ball: who is in and who bowls. */
const unscored = (inn: Innings, state: LiveMatchState): Innings => ({
  ...inn,
  total_runs: 0,
  total_wickets: 0,
  total_balls: 0,
  total_overs: 0,
  is_completed: false,
  extras_total: 0,
  extras_wides: 0,
  batting_performances: inn.batting_performances
    ?.filter((b) => b.user_id === state.striker_id || b.user_id === state.non_striker_id)
    .map((b) => ({ ...b, runs_scored: 0, balls_faced: 0, fours: 0, sixes: 0, is_out: false, dismissal_type: null, is_current_batsman: true, is_striker: b.user_id === state.striker_id })),
  bowling_performances: inn.bowling_performances
    ?.filter((b) => b.user_id === state.bowler_id)
    .map((b) => ({ ...b, overs_bowled: 0, balls_bowled: 0, runs_conceded: 0, wickets_taken: 0, maidens: 0, wides: 0, is_current_bowler: true })),
  fall_of_wickets: [],
  partnerships: [],
  ball_by_ball: [],
});

const bareMatch = (match: Match, state: LiveMatchState): Match => {
  const told = eachText(match, BARE_NAMES);
  const plain = (t: MatchTeam | null | undefined) => t && { ...t, short_name: null };
  const now = state.striker_name && state.status === "live" ? state.innings_number! : null;
  return {
    ...told,
    ...(now && {
      innings: told.innings
        ?.filter((i) => i.innings_number <= now)
        .map((i) => (i.innings_number === now ? unscored(i, state) : i)),
    }),
    title: "Reds v Blues",
    venue: null,
    tournament: null,
    umpire1_name: null,
    umpire2_name: null,
    toss_winner_team_id: null,
    toss_decision: null,
    team1: plain(told.team1) as Match["team1"],
    team2: plain(told.team2) as Match["team2"],
  };
};

/** The last batter: the partner has gone, nobody comes in. */
const aloneState = (state: LiveMatchState): LiveMatchState =>
  state.striker_name
    ? {
        ...state,
        total_wickets: 10,
        non_striker_id: null,
        non_striker_name: null,
        non_striker_runs: null,
        non_striker_balls: null,
        non_striker_fours: null,
        non_striker_sixes: null,
        bats_alone: true,
        partnership_runs: 3,
        partnership_balls: 4,
      }
    : state;

/** The gallery's match at one moment, with one kind of data. */
export function galleryMatch(at: GalleryState, data: GalleryData): GalleryMatch {
  const state = STATES[at];
  const match = at === "result" ? DEMO_RESULT_MATCH : DEMO_MATCH_DETAILS;
  const plain: GalleryMatch = { state, match, snapshots: DEMO_SNAPSHOTS, sponsors: SPONSORS, career: DEMO_CAREER };
  switch (data) {
    case "long":
      return { ...plain, state: longState(state), match: longMatch(match), snapshots: eachText(DEMO_SNAPSHOTS, LONG), sponsors: eachText(SPONSORS, LONG) };
    case "alone":
      return { ...plain, state: aloneState(state) };
    case "photos": {
      const drawn = withPhotos(match);
      return {
        ...plain,
        state: { ...state, team_colors: DARK, team1_logo_url: drawn.team1?.logo_url ?? null, team2_logo_url: drawn.team2?.logo_url ?? null },
        match: drawn,
        sponsors: SPONSORS.map((s, i) => ({ ...s, logoUrl: MARKS[i % MARKS.length] })),
        career: { ...DEMO_CAREER, avatarUrl: face(1) },
      };
    }
    case "bare":
      return { ...plain, state: bareState(state), match: bareMatch(match, state), snapshots: { series: {} }, sponsors: SPONSORS.slice(1, 2), career: { avatarUrl: null, career: null } };
    default:
      return plain;
  }
}
