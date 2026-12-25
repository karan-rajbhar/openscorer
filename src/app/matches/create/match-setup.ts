/**
 * Pure helpers for the new-match form: format presets, which teams the
 * user may pick on each side (mirrors the checks in `createMatch`), the
 * reason the form cannot be submitted yet, and the last-used setup kept in
 * localStorage.
 */
import type { MatchFormat, MatchFormData } from "../types";
import { matchFormatLabel, namedFormat } from "~/lib/cricket";
import type { ClubSide, MatchesRow } from "~/lib/firebase/types";
import { leadsTeam } from "~/lib/firebase/who-may";
import { isTwoInningsMatch, MATCH_DAYS } from "~/lib/multi-innings";

export interface SetupTeam {
  id: string;
  name: string;
  short_name?: string | null;
  logo_url?: string | null;
  club_id?: string | null;
  created_by?: string | null;
  captain_id?: string | null;
  vice_captain_id?: string | null;
  /** Players on the squad, when the team doc carries its roster. */
  player_count?: number | null;
  /** Their user ids, from the same roster. */
  player_ids?: string[];
  /** The squad by name, from the same roster. */
  players?: { id: string; name: string }[];
}

/**
 * Whether the opponent looks like an outside team, so its players should
 * stay out of the club's statistics: a club match where your team's
 * players have played for the club and none of the opponent's squad has.
 * An empty squad (a team made on the spot) tells nothing, nor does a club
 * nobody has played for yet, so the answer is then no.
 */
export function looksLikeOutsideOpponent(input: {
  clubId: string;
  opponentPlayerIds: readonly string[] | undefined;
  /** `hasClubRecords` of your team's players; undefined while loading. */
  yourTeamHasClubRecords: boolean | undefined;
  /** `hasClubRecords` of the opponent's; undefined while loading. */
  hasClubRecords: boolean | undefined;
}): boolean {
  return (
    !!input.clubId &&
    !!input.opponentPlayerIds?.length &&
    input.yourTeamHasClubRecords === true &&
    input.hasClubRecords === false
  );
}

export interface FormatPreset {
  format: MatchFormat;
  label: string;
  overs: number | null;
}

export const FORMAT_PRESETS: readonly FormatPreset[] = [
  { format: "T20", label: "T20", overs: 20 },
  { format: "T10", label: "T10", overs: 10 },
  { format: "ODI", label: "ODI", overs: 50 },
  // Two innings a side, no overs limit, over the days chosen.
  { format: "Test", label: "Test", overs: null },
  { format: "Custom", label: "Custom", overs: null },
];

export const LIMITS = {
  overs: { min: 1, max: 50 },
  /** An overs limit on each innings of a two-innings match. */
  inningsOvers: { min: 1, max: 200 },
  wickets: { min: 1, max: 15 },
  ballsPerOver: { min: 2, max: 12 },
  days: MATCH_DAYS,
} as const;

/** Days a Test is played over unless the form says otherwise. */
export const TEST_DAYS_DEFAULT = 5;

const inRange = (n: number, r: { min: number; max: number }) =>
  Number.isInteger(n) && n >= r.min && n <= r.max;

/** A figure kept somewhere, or `d` when it is none a form would take. */
const num = (n: unknown, r: { min: number; max: number }, d: number) =>
  typeof n === "number" && inRange(n, r) ? n : d;

/** Format that matches a number of overs (Custom when no preset does). */
export function formatForOvers(overs: number): MatchFormat {
  return (
    FORMAT_PRESETS.find((p) => p.overs === overs)?.format ?? "Custom"
  );
}

/** What a tournament stores about its matches' rules. */
export interface TournamentRulesSource {
  match_format?: string | null;
  overs_per_innings?: number | null;
  /** Legacy field, read when `overs_per_innings` is not set. */
  custom_overs?: number | null;
  wickets_per_innings?: number | null;
  /** Days of its matches when they are Tests. */
  match_days?: number | null;
  /** Its matches take this from it, whatever was chosen before. */
  last_man_stands?: boolean | null;
}

/**
 * A tournament's match format in the app's one wording (`matchFormatLabel`):
 * "T20 · 20 overs", or "8 overs" for Custom; null when it sets none.
 */
export function tournamentFormatLabel(t: TournamentRulesSource): string | null {
  const rules = tournamentRules(t);
  if (rules.format === "Test") {
    return matchFormatLabel({
      match_format: "Test",
      innings_per_side: 2,
      days: rules.days,
      overs_per_innings: null,
    });
  }
  if (rules.overs === undefined) {
    return namedFormat({ match_format: t.match_format });
  }
  return matchFormatLabel({
    match_format: rules.format,
    overs_per_innings: rules.overs,
  });
}

/**
 * The format, overs and wickets a tournament sets for its matches; a field
 * is missing when the tournament does not set it (or sets it out of range).
 */
export function tournamentRules(t: TournamentRulesSource): {
  format?: MatchFormat;
  overs?: number;
  wickets?: number;
  /** A Test tournament's match days. */
  days?: number;
} {
  const preset = FORMAT_PRESETS.find((p) => p.format === t.match_format);
  const overs = t.overs_per_innings ?? preset?.overs ?? t.custom_overs ?? null;
  const rules: {
    format?: MatchFormat;
    overs?: number;
    wickets?: number;
    days?: number;
  } = {};
  if (t.match_format === "Test") {
    // Two innings a side and no overs limit: the days are what it sets.
    rules.format = "Test";
    rules.days =
      typeof t.match_days === "number" && inRange(t.match_days, LIMITS.days)
        ? t.match_days
        : TEST_DAYS_DEFAULT;
  } else if (overs !== null && inRange(overs, LIMITS.overs)) {
    rules.overs = overs;
    rules.format = formatForOvers(overs);
  }
  const wickets = t.wickets_per_innings;
  if (typeof wickets === "number" && inRange(wickets, LIMITS.wickets)) {
    rules.wickets = wickets;
  }
  return rules;
}

export function defaultTitle(team1?: SetupTeam, team2?: SetupTeam) {
  if (!team1 || !team2) return "";
  return `${team1.name} vs ${team2.name}`;
}

// ---------------------------------------------------------------------------
// Team eligibility
// ---------------------------------------------------------------------------

export interface TeamGroup {
  label: string;
  teams: SetupTeam[];
}

export interface EligibilityInput {
  teams: SetupTeam[];
  userId: string;
  playerTeamIds: readonly string[];
  clubAdminIds: ReadonlySet<string>;
  tournamentId: string;
  clubId: string;
  tournamentTeamIds: ReadonlySet<string>;
  /** Tournament created by the user or by a club they run. */
  isTournamentOrganizer: boolean;
}

/** Teams the user has a stake in: created, lead, plays for, or runs the club. */
export function myTeamIdsOf(
  teams: SetupTeam[],
  userId: string,
  playerTeamIds: readonly string[],
  clubAdminIds: ReadonlySet<string>,
): Set<string> {
  const players = new Set(playerTeamIds);
  const mine = new Set<string>();
  for (const t of teams) {
    if (
      leadsTeam(t, userId) ||
      players.has(t.id) ||
      (t.club_id && clubAdminIds.has(t.club_id))
    ) {
      mine.add(t.id);
    }
  }
  return mine;
}

/**
 * Groups of teams that may be picked as Team 1 (host) and Team 2
 * (opponent). The other side's selection is not excluded here; the picker
 * does that.
 */
export function teamGroups(input: EligibilityInput): {
  myTeamIds: Set<string>;
  team1: TeamGroup[];
  team2: TeamGroup[];
} {
  const { teams, tournamentId, clubId, tournamentTeamIds, clubAdminIds } =
    input;
  const myTeamIds = myTeamIdsOf(
    teams,
    input.userId,
    input.playerTeamIds,
    clubAdminIds,
  );
  const isClubOrganizer = Boolean(clubId && clubAdminIds.has(clubId));
  // In a tournament only its organisers may host with a team it has not
  // confirmed (createMatch refuses anyone else).
  const hostable = (t: SetupTeam) =>
    myTeamIds.has(t.id) &&
    (!tournamentId || input.isTournamentOrganizer || tournamentTeamIds.has(t.id));

  const team1: TeamGroup[] = [
    { label: "My teams", teams: teams.filter(hostable) },
    {
      label: "Tournament teams",
      teams: input.isTournamentOrganizer
        ? teams.filter(
            (t) => tournamentTeamIds.has(t.id) && !myTeamIds.has(t.id),
          )
        : [],
    },
    {
      label: "Club teams",
      teams: isClubOrganizer
        ? teams.filter((t) => t.club_id === clubId && !myTeamIds.has(t.id))
        : [],
    },
  ];

  let team2: TeamGroup[];
  if (tournamentId) {
    team2 = [
      {
        label: "Tournament teams",
        teams: teams.filter((t) => tournamentTeamIds.has(t.id)),
      },
    ];
  } else if (clubId) {
    team2 = [
      {
        label: "Club teams",
        teams: teams.filter((t) => t.club_id === clubId),
      },
      {
        label: "My other teams",
        teams: teams.filter(
          (t) => myTeamIds.has(t.id) && t.club_id !== clubId,
        ),
      },
    ];
  } else {
    team2 = [
      { label: "My teams", teams: teams.filter((t) => myTeamIds.has(t.id)) },
    ];
  }

  const nonEmpty = (groups: TeamGroup[]) =>
    groups.filter((g) => g.teams.length > 0);
  return { myTeamIds, team1: nonEmpty(team1), team2: nonEmpty(team2) };
}

/**
 * "Your team" in the first match made on a device (later it is the last
 * one's): the one team somebody runs. "" where they run none or several, for
 * a club it is not in, and for an organiser, who names both teams.
 */
export function onlyTeamOf({
  teams,
  userId,
  clubAdminIds,
  clubId,
  isTournamentOrganizer,
}: Omit<
  EligibilityInput,
  "playerTeamIds" | "tournamentId" | "tournamentTeamIds"
>): string {
  const [id, another] = myTeamIdsOf(teams, userId, [], clubAdminIds);
  if (!id || another || isTournamentOrganizer) return "";
  const team = teams.find((t) => t.id === id);
  return clubId && team?.club_id !== clubId ? "" : id;
}

/**
 * Whether a match hosted by `team1` may be put in the club, as `createMatch`
 * asks: the user runs the club, or that team is in it.
 */
export function mayPlayForClub(
  clubId: string,
  team1: SetupTeam | undefined,
  clubAdminIds: ReadonlySet<string>,
): boolean {
  return clubAdminIds.has(clubId) || team1?.club_id === clubId;
}

/**
 * Whether `createMatch` takes `team` as the opponent in the club's match: a
 * team of the club, or one the user leads. Playing in it is not enough
 * there, as it is in a friendly.
 */
export function mayMeetInClub(
  clubId: string,
  team: SetupTeam,
  userId: string,
): boolean {
  return team.club_id === clubId || leadsTeam(team, userId);
}

/** Recently used teams first (most recent first), then the rest by name. */
export function sortByRecent(
  teams: SetupTeam[],
  recentIds: readonly string[],
): SetupTeam[] {
  const rank = new Map(recentIds.map((id, i) => [id, i]));
  return [...teams].sort((a, b) => {
    const ra = rank.get(a.id) ?? Number.POSITIVE_INFINITY;
    const rb = rank.get(b.id) ?? Number.POSITIVE_INFINITY;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

/** Case- and accent-insensitive match on name or short name. */
export function matchesTeamQuery(team: SetupTeam, query: string) {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim();
  const q = norm(query);
  if (!q) return true;
  return (
    norm(team.name).includes(q) ||
    Boolean(team.short_name && norm(team.short_name).includes(q))
  );
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface SetupValues {
  team1Id: string;
  team2Id: string;
  /** Null: no overs limit (a two-innings match only). */
  oversPerInnings: number | null;
  /** 2: each side bats twice. Absent: 1. */
  inningsPerSide?: 1 | 2;
  /** Days of a two-innings match. */
  days?: number;
  wicketsPerInnings: number;
  ballsPerOver: number;
  when: "now" | "later";
  scheduledAt: string;
}


const FIELD_NAMES = {
  overs: "Overs",
  inningsOvers: "Overs",
  wickets: "Wickets",
  ballsPerOver: "Balls per over",
  days: "Days",
} as const;

/** Inline message for a number field outside its range, or null. */
export function fieldError(field: keyof typeof LIMITS, n: number) {
  const r = LIMITS[field];
  return inRange(n, r)
    ? null
    : `${FIELD_NAMES[field]} must be between ${r.min} and ${r.max}`;
}

/**
 * Plain-language reason the match cannot be created yet, or null.
 * `eligible1` / `eligible2` are the ids the user may pick on each side.
 */
export function setupBlocker(
  v: SetupValues,
  eligible1: ReadonlySet<string>,
  eligible2: ReadonlySet<string>,
  /** An organiser's fixture: two teams, neither of them "yours". */
  neutral = false,
): string | null {
  if (!v.team1Id) return neutral ? "Choose the first team" : "Choose your team";
  if (!v.team2Id)
    return neutral ? "Choose the second team" : "Choose the opponent";
  if (v.team1Id === v.team2Id) return "Pick two different teams";
  if (!eligible1.has(v.team1Id)) return "You can't host a match for that team";
  if (!eligible2.has(v.team2Id))
    return "That opponent can't be picked for this match";
  const twoInnings = v.inningsPerSide === 2;
  const overs =
    v.oversPerInnings === null
      ? twoInnings
        ? null
        : "Set the overs per side"
      : fieldError(twoInnings ? "inningsOvers" : "overs", v.oversPerInnings);
  const rules =
    overs ??
    fieldError("wickets", v.wicketsPerInnings) ??
    fieldError("ballsPerOver", v.ballsPerOver) ??
    (twoInnings ? fieldError("days", v.days ?? 0) : null);
  if (rules) return rules;
  if (v.when === "later" && !v.scheduledAt) return "Pick a date and time";
  return null;
}

// ---------------------------------------------------------------------------
// Last-used setup (per browser)
// ---------------------------------------------------------------------------

export const SETUP_STORAGE_KEY = "openscorer:last-match-setup";
const MAX_RECENT = 8;

export interface StoredSetup {
  matchFormat: MatchFormat;
  oversPerInnings: number;
  /** Innings a side (Custom two-innings matches; a Test is always 2). */
  inningsPerSide: 1 | 2;
  /** Days of a two-innings match. */
  days: number;
  wicketsPerInnings: number;
  /** The last batter bats on alone. */
  lastManStands: boolean;
  ballsPerOver: number;
  wideCountsAsBallFaced: boolean;
  wideRunsToBatsman: boolean;
  noballExtrasToBatsman: boolean;
  lastTeam1Id: string;
  recentTeamIds: string[];
}

export const DEFAULT_SETUP: StoredSetup = {
  matchFormat: "T20",
  oversPerInnings: 20,
  inningsPerSide: 1,
  days: TEST_DAYS_DEFAULT,
  wicketsPerInnings: 10,
  lastManStands: false,
  ballsPerOver: 6,
  wideCountsAsBallFaced: false,
  wideRunsToBatsman: false,
  noballExtrasToBatsman: false,
  lastTeam1Id: "",
  recentTeamIds: [],
};

const FORMATS = new Set<string>(FORMAT_PRESETS.map((p) => p.format));

export function loadSetup(): StoredSetup {
  try {
    const raw = window.localStorage.getItem(SETUP_STORAGE_KEY);
    if (!raw) return DEFAULT_SETUP;
    const parsed = JSON.parse(raw) as Partial<StoredSetup>;
    const bool = (b: unknown) => b === true;
    return {
      matchFormat:
        typeof parsed.matchFormat === "string" && FORMATS.has(parsed.matchFormat)
          ? parsed.matchFormat
          : DEFAULT_SETUP.matchFormat,
      oversPerInnings: num(
        parsed.oversPerInnings,
        LIMITS.inningsOvers,
        DEFAULT_SETUP.oversPerInnings,
      ),
      inningsPerSide: parsed.inningsPerSide === 2 ? 2 : 1,
      days: num(parsed.days, LIMITS.days, DEFAULT_SETUP.days),
      wicketsPerInnings: num(
        parsed.wicketsPerInnings,
        LIMITS.wickets,
        DEFAULT_SETUP.wicketsPerInnings,
      ),
      lastManStands: bool(parsed.lastManStands),
      ballsPerOver: num(
        parsed.ballsPerOver,
        LIMITS.ballsPerOver,
        DEFAULT_SETUP.ballsPerOver,
      ),
      wideCountsAsBallFaced: bool(parsed.wideCountsAsBallFaced),
      wideRunsToBatsman: bool(parsed.wideRunsToBatsman),
      noballExtrasToBatsman: bool(parsed.noballExtrasToBatsman),
      lastTeam1Id:
        typeof parsed.lastTeam1Id === "string" ? parsed.lastTeam1Id : "",
      recentTeamIds: Array.isArray(parsed.recentTeamIds)
        ? parsed.recentTeamIds
            .filter((id): id is string => typeof id === "string")
            .slice(0, MAX_RECENT)
        : [],
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

export function saveSetup(
  setup: Omit<StoredSetup, "recentTeamIds" | "lastTeam1Id">,
  team1Id: string,
  team2Id: string,
) {
  try {
    const previous = loadSetup().recentTeamIds;
    const recentTeamIds = [
      team1Id,
      team2Id,
      ...previous.filter((id) => id !== team1Id && id !== team2Id),
    ].slice(0, MAX_RECENT);
    const value: StoredSetup = { ...setup, lastTeam1Id: team1Id, recentTeamIds };
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage blocked or full: the form still works with defaults.
  }
}

// ---------------------------------------------------------------------------
// The match before, again ("Play again": `/matches/create?again=<id>`)
// ---------------------------------------------------------------------------

/** What the next match takes from one there is (`fetchMatchBefore`). */
export const MATCH_BEFORE_FIELDS = [
  "id",
  "match_format",
  "overs_per_innings",
  "innings_per_side",
  "days",
  "wickets_per_innings",
  "balls_per_over",
  "max_balls_per_over",
  "wide_counts_as_ball_faced",
  "noball_counts_as_ball_faced",
  "wide_runs_to_batsman",
  "noball_extras_to_batsman",
  "free_hit",
  "last_man_stands",
  "golden_ball",
  "team1_id",
  "team2_id",
  "team1_snapshot",
  "team2_snapshot",
  "venue",
  "club_id",
  "club_side",
] as const satisfies readonly (keyof MatchesRow)[];

export type MatchBefore = Pick<MatchesRow, (typeof MATCH_BEFORE_FIELDS)[number]>;

/** Rules set in "Match settings" once a match is there: a new one has no field for them. */
export type OtherRules = Pick<
  MatchFormData,
  | "lastManStands"
  | "goldenBall"
  | "maxBallsPerOver"
  | "freeHit"
  | "noBallCountsAsBallFaced"
>;

/**
 * The last setup of this device with the rules of the match before in it,
 * and that match's first team as yours. What the match leaves open stays.
 */
export function setupAfter(
  before: MatchBefore | null | undefined,
  last: StoredSetup,
): StoredSetup & OtherRules {
  if (!before) return last;
  const test = before.match_format === "Test";
  const two = isTwoInningsMatch(before);
  const overs = num(
    before.overs_per_innings,
    two ? LIMITS.inningsOvers : LIMITS.overs,
    last.oversPerInnings,
  );
  return {
    ...last,
    matchFormat: test ? "Test" : two ? "Custom" : formatForOvers(overs),
    // A Test has two by itself: the choice for any other match stays.
    inningsPerSide: test ? last.inningsPerSide : two ? 2 : 1,
    oversPerInnings: overs,
    days: num(before.days, LIMITS.days, last.days),
    wicketsPerInnings: num(
      before.wickets_per_innings,
      LIMITS.wickets,
      last.wicketsPerInnings,
    ),
    ballsPerOver: num(
      before.balls_per_over,
      LIMITS.ballsPerOver,
      last.ballsPerOver,
    ),
    wideCountsAsBallFaced: Boolean(before.wide_counts_as_ball_faced),
    wideRunsToBatsman: Boolean(before.wide_runs_to_batsman),
    noballExtrasToBatsman: Boolean(before.noball_extras_to_batsman),
    lastManStands: Boolean(before.last_man_stands),
    goldenBall: Boolean(before.golden_ball),
    maxBallsPerOver: before.max_balls_per_over ?? null,
    // On unless switched off, as `settingsOf` has them.
    freeHit: before.free_hit !== false,
    noBallCountsAsBallFaced: before.noball_counts_as_ball_faced !== false,
    lastTeam1Id: before.team1_id,
  };
}

/**
 * Both teams of the match before, each on its side; the other way round when
 * only the second may be your team. One that this person may not choose any
 * more is left out (""). `may1`, `may2`: the ids each side may have.
 */
export function sidesAfter(
  before: MatchBefore,
  may1: ReadonlySet<string>,
  may2: ReadonlySet<string>,
): { team1Id: string; team2Id: string; clubSide: ClubSide } {
  const { team1_id: one, team2_id: two } = before;
  const turned = !may1.has(one) && may1.has(two);
  const [first, second] = turned ? [two, one] : [one, two];
  const side = before.club_side ?? "both";
  return {
    team1Id: may1.has(first) ? first : "",
    team2Id: may2.has(second) ? second : "",
    clubSide:
      !turned || side === "both" ? side : side === "team1" ? "team2" : "team1",
  };
}

/**
 * Above a match that goes by another: which, and what is missing while a side
 * is still empty. `chosen`: the ids of the two sides.
 */
export function beforeWords(
  before: MatchBefore,
  chosen: readonly (string | undefined)[],
): string {
  const { team1_id, team2_id, team1_snapshot: one, team2_snapshot: two } = before;
  // Matches from before the copies hold no names.
  if (!one || !two) return "Filled in from the match before.";
  const from = `Filled in from ${one.name} v ${two.name}.`;
  if (chosen.every(Boolean)) return from;
  const out = [
    !chosen.includes(team1_id) && one.name,
    !chosen.includes(team2_id) && two.name,
  ].filter(Boolean);
  if (out.length === 2) return `${from} They are not your teams, so they are left out.`;
  return out.length
    ? `${from} ${out[0]} is not one of your teams, so it is left out.`
    : from;
}
