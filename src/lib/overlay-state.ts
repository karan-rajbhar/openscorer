/**
 * What the control room has put on a match's broadcast overlay, kept in one
 * document, `overlay_state/{matchId}`:
 *
 * - `scene`: what stays on air until changed: the look and its colours,
 *   where the score bar sits, a graphic or a card, ticker, sponsors, sound;
 * - `auto`: which graphics the overlay shows by itself (rule id ->
 *   `{ on, seconds }`);
 * - `strap`: the lower third on air, with when it went up (server ms);
 * - `cue`: the latest one-off event card (`{ id, kind, at }`);
 * - `cleared`: when a layer was last taken off (Clear, Take off, Back to
 *   score bug), so the overlay also takes off the graphic it put up there
 *   by itself, and `rest`, when that was twice in a row: then nothing comes
 *   by itself until the match goes on;
 * - `snapshots`: the tournament's table, leaders and players' figures as a
 *   control room sent them, until the overlay has read them itself;
 * - `version`, `last_command_id`, `at`: every command bumps the version and
 *   names the control room's id for it (its confirmation that the command
 *   went on air), `at` being the server time of that write.
 *
 * `POST /api/overlay/command` merges each command into it (1 write); the
 * overlay and the control room listen to it (1 read on load, 1 per
 * command). An overlay that loads or reloads (OBS refreshes its browser
 * sources) therefore starts from what is on air, and replays an event card
 * only if it is a few seconds old.
 *
 * Pure: shared by the server route, the overlay and the control room.
 */

import type {
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LeaderboardSnapshot,
  LowerThirdStrapType,
  OverlaySnapshots,
  PresentationCardType,
  ProducerCommand,
  SeriesFigures,
  SponsorItem,
} from "~/components/overlay/types";
import {
  AUTO_RULE_IDS,
  DEFAULT_AUTO_RULES as GRAPHICS_AUTO_RULES,
  resolveAutoRules,
} from "~/components/overlay/auto-graphics";
import {
  DEFAULT_OVERLAY_THEME,
  resolveOverlayTheme,
  type OwnColours,
} from "~/components/overlay/overlay-themes";

export const OVERLAY_STATE_COLLECTION = "overlay_state";

export type SceneLayout = "bottom" | "top" | "compact";

export interface OverlayScene {
  /** The graphic the producer put up (never beside a `card`); null: none. */
  view: BroadcastViewId | null;
  /** Where the score bar sits. */
  layout: SceneLayout;
  /** The look (`~/components/overlay/overlay-themes`). */
  theme: string;
  /** Two colours in place of the look's own; null: its own. */
  colours: OwnColours | null;
  /** The score bar shown at all. */
  showBug: boolean;
  /** Event-card sounds from the overlay (off: most streams have commentary). */
  sound: boolean;
  /** 0..1 */
  volume: number;
  /** Lifts the bar at the foot (px of the 1920x1080 picture). */
  marginOffsetPx: number;
  tickerVisible: boolean;
  tickerText: string;
  /** A short sponsor line on the score bar. */
  sponsor: string;
  /** Sponsors, in turns in the corner and all together on their card. */
  sponsors: SponsorItem[];
  /** Moves on with each "next sponsor" (Stream Deck): who is shown first. */
  sponsorIndex: number;
  /** The card the producer put up (never beside a `view`). */
  card: PresentationCardType;
  /**
   * When that card or view goes by itself (server time, ms); null: it stays
   * until it is taken off. Read it through {@link pictureEndsAt}: it is left
   * as it was when nothing is up any more.
   */
  until: number | null;
  /** The OBS scene replays play in ("": save the clip only). */
  replayScene: string;
  /** Holding while the score is corrected (`HoldScreen`); null: on air. */
  hold: HoldMode | null;
}

export type HoldMode = "black" | "clean" | "card";

export const DEFAULT_SCENE: OverlayScene = {
  view: null,
  layout: "bottom",
  theme: DEFAULT_OVERLAY_THEME,
  colours: null,
  showBug: true,
  sound: false,
  volume: 0.8,
  marginOffsetPx: 0,
  tickerVisible: false,
  tickerText: "",
  sponsor: "",
  sponsors: [],
  sponsorIndex: 0,
  card: "none",
  until: null,
  replayScene: "Replay",
  hold: null,
};

/** One automatic-graphics rule: on or off, and seconds on air. */
export interface AutoRule {
  on: boolean;
  seconds: number;
}

/**
 * Rule id -> rule, as stored. The ids, labels and defaults are the
 * graphics' (`~/components/overlay/auto-graphics`); ids stored before them
 * (four, six, wicket, milestone, free_hit) still apply
 * (`resolveAutoRules`).
 */
export type AutoRules = Record<string, AutoRule>;

export const DEFAULT_AUTO_RULES: AutoRules = GRAPHICS_AUTO_RULES;

/** Replays need OBS set up first: "Automatic" leaves them as they are. */
export const isReplayRule = (id: string) => id.startsWith("replay_");

/** Every rule off: the producer runs the graphics. */
export function manualAutoRules(
  rules: AutoRules = DEFAULT_AUTO_RULES,
): AutoRules {
  return Object.fromEntries(
    Object.entries(rules).map(([id, rule]) => [id, { ...rule, on: false }]),
  );
}

export type StingKind = NonNullable<ProducerCommand["stingType"]>;

/**
 * A command as it arrives (the route only checked `type`): every field is
 * validated before use.
 */
export type OverlayCommandInput = { type: string } & Partial<
  Omit<ProducerCommand, "type">
>;

/** The latest one-off event card. */
export interface OverlayCue {
  id: string;
  kind: StingKind;
  /** Server time (ms) it was sent. */
  at: number;
}

/** The lower third on air and when it went up (server ms). */
export type StoredStrap = ActiveLowerThirdStrap & { at: number };

/** The layers a producer takes off, automatic graphics included. */
export const CLEARABLE_LAYERS = ["view", "card", "strap", "sting"] as const;
export type ClearableLayer = (typeof CLEARABLE_LAYERS)[number];

/**
 * Server time (ms) each layer was last taken off, and of a second take-off
 * in a row (`rest`): what comes by itself rests until the match goes on.
 */
export type OverlayCleared = Partial<Record<ClearableLayer | "rest", number>>;

export interface OverlayStateDoc {
  match_id: string;
  version: number;
  last_command_id: string | null;
  /** Server time (ms) of the latest command. */
  at: number;
  scene: Partial<OverlayScene>;
  auto?: AutoRules;
  strap: StoredStrap | null;
  cue: OverlayCue | null;
  /** Data for the standings / leaders / next-match / tournament cards. */
  snapshots?: OverlaySnapshots | null;
  cleared?: OverlayCleared;
}

/** A command's change to the overlay state; absent fields stay as they are. */
export interface OverlayStatePatch {
  scene?: Partial<OverlayScene>;
  strap?: StoredStrap | null;
  cue?: OverlayCue | null;
  auto?: AutoRules;
  /** `auto` has only what changes (see {@link rulesAfter}). */
  only?: true;
  snapshots?: OverlaySnapshots | null;
  /** Layers taken off (merged one by one). */
  cleared?: OverlayCleared;
  /** Show the next sponsor now (the server adds one to `sponsorIndex`). */
  nextSponsor?: true;
}

const LAYOUTS: readonly SceneLayout[] = ["bottom", "top", "compact"];

const VIEW_IDS: readonly BroadcastViewId[] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "36",
  "37",
  "38",
  "39",
  "40",
  "41",
  "48",
  "42",
  "43",
  "44",
  "45",
  "46",
  "47",
];

const CARDS: readonly PresentationCardType[] = [
  "none",
  "toss",
  "playing_xi",
  "scorecard",
  "partnership",
  "result",
  "over_summary",
];

const STRAP_TYPES: readonly LowerThirdStrapType[] = [
  "batsman",
  "bowler",
  "partnership",
  "target",
  "powerplay",
  "drinks",
  "timeout",
  "rain_delay",
  "innings_break",
  "custom",
  "last_wicket",
  "win_predictor",
  "commentary",
  "message",
  "new_batter",
  "new_bowler",
  "over_end",
];

const MESSAGE_FORMS = ["single", "double", "baseline"] as const;
const HOLDS: readonly HoldMode[] = ["black", "clean", "card"];

const STING_KINDS: readonly StingKind[] = [
  "four",
  "six",
  "wicket",
  "milestone",
  "free_hit",
];

const MAX_TEXT = 200;
const MAX_SPONSORS = 12;
const MAX_RULES = 32;
const HEX = /^#[0-9a-f]{6}$/i;
const RULE_ID = /^[a-z][a-z0-9_]{0,39}$/;

function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

function text(v: unknown, max = MAX_TEXT): string | undefined {
  return typeof v === "string" ? v.slice(0, max) : undefined;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function sponsorsOf(v: unknown): SponsorItem[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v
    .filter(
      (s): s is SponsorItem =>
        !!s &&
        typeof s === "object" &&
        typeof (s as SponsorItem).id === "string" &&
        typeof (s as SponsorItem).name === "string" &&
        (s as SponsorItem).name.trim() !== "",
    )
    .slice(0, MAX_SPONSORS)
    .map((s) => ({
      id: s.id.slice(0, 64),
      name: s.name.slice(0, 80),
      ...(typeof s.tagline === "string" && s.tagline
        ? { tagline: s.tagline.slice(0, 120) }
        : {}),
      ...(typeof s.logoUrl === "string" && /^https?:\/\//.test(s.logoUrl)
        ? { logoUrl: s.logoUrl.slice(0, 500) }
        : {}),
    }));
}

/**
 * The corner sponsors from a list of names, one per line: a line naming a
 * sponsor already on air (`onAir`, case aside) keeps that sponsor whole
 * (id, logo, tagline), so editing the names never drops a logo; a new
 * line gets a fresh id.
 */
export function sponsorsFromLines(
  text: string,
  onAir: readonly SponsorItem[],
): SponsorItem[] {
  const left = [...onAir];
  const used = new Set<string>();
  const out: SponsorItem[] = [];
  for (const name of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const at = left.findIndex(
      (s) => s.name.trim().toLowerCase() === name.toLowerCase(),
    );
    const kept = at >= 0 ? left.splice(at, 1)[0]! : null;
    out.push(kept ?? { id: "", name });
    if (kept) used.add(kept.id);
  }
  let n = 0;
  for (const s of out) {
    if (s.id) continue;
    do n += 1;
    while (used.has(`s${n}`));
    s.id = `s${n}`;
    used.add(s.id);
  }
  return out;
}

const isHex = (v: unknown): v is string =>
  typeof v === "string" && HEX.test(v);

function coloursOf(v: unknown): OwnColours | undefined {
  const c = v as OwnColours | null | undefined;
  return isHex(c?.primary) && isHex(c?.accent)
    ? { primary: c.primary, accent: c.accent }
    : undefined;
}

function autoRulesOf(v: unknown): AutoRules | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: AutoRules = {};
  for (const [id, rule] of Object.entries(v).slice(0, MAX_RULES)) {
    const r = rule as AutoRule | undefined;
    if (!RULE_ID.test(id) || !r || typeof r.on !== "boolean") continue;
    const seconds = Number.isFinite(r.seconds) ? clamp(r.seconds, 1, 120) : 5;
    out[id] = { on: r.on, seconds };
  }
  return out;
}

function strapOf(v: unknown, at: number): StoredStrap | undefined {
  const s = v as ActiveLowerThirdStrap | undefined;
  if (!s || typeof s !== "object" || !isOneOf(STRAP_TYPES, s.type)) {
    return undefined;
  }
  const out: StoredStrap = {
    id: text(s.id, 64) || `strap-${at}`,
    type: s.type,
    title: text(s.title) ?? "",
    at,
  };
  for (const key of ["subtitle", "detail", "badge", "customText"] as const) {
    const value = text(s[key]);
    if (value) out[key] = value;
  }
  if (typeof s.durationMs === "number" && Number.isFinite(s.durationMs)) {
    out.durationMs = clamp(Math.round(s.durationMs), -1, 30 * 60 * 1000);
  }
  if (isOneOf(MESSAGE_FORMS, s.form)) out.form = s.form;
  return out;
}

const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

/** Snapshot rows a card shows at most (the command stays well under 16 KB). */
const MAX_TABLE_ROWS = 16;
const MAX_LEADERS = 10;
const MAX_SERIES_PLAYERS = 30;

function seriesOf(v: unknown): Record<string, SeriesFigures> | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, SeriesFigures> = {};
  for (const [id, raw] of Object.entries(v).slice(0, MAX_SERIES_PLAYERS)) {
    const f = raw as Record<string, unknown> | null;
    const matches = num(f?.matches);
    if (!/^[\w-]{1,128}$/.test(id) || !f || matches === undefined) continue;
    const fig: SeriesFigures = { matches };
    for (const k of ["runs", "average", "strikeRate", "wickets", "economy"] as const) {
      const value = num(f[k]);
      if (value !== undefined) fig[k] = value;
    }
    for (const k of ["highest", "best"] as const) {
      const value = text(f[k], 16);
      if (value) fig[k] = value;
    }
    out[id] = fig;
  }
  return out;
}

function leaderboardOf(v: unknown): LeaderboardSnapshot | undefined {
  const lb = v as Record<string, unknown> | null | undefined;
  if (!lb || !Array.isArray(lb.rows)) return undefined;
  return {
    title: text(lb.title, 80) || "Leaders",
    metric: text(lb.metric, 20) || "",
    rows: lb.rows.slice(0, MAX_LEADERS).flatMap((raw) => {
      const row = raw as Record<string, unknown>;
      const name = text(row?.name, 80);
      const value = num(row?.value) ?? text(row?.value, 16);
      if (!name || value === undefined) return [];
      return [
        {
          name,
          team: text(row.team, 80) ?? null,
          value,
          detail: text(row.detail, 80) ?? null,
          playerId: text(row.playerId, 128) ?? null,
        },
      ];
    }),
  };
}

/** Snapshots from the control room, validated and capped; null clears. */
export function snapshotsOf(v: unknown): OverlaySnapshots | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const out: OverlaySnapshots = {};
  const pt = r.pointsTable as Record<string, unknown> | null | undefined;
  if (pt && Array.isArray(pt.rows)) {
    out.pointsTable = {
      title: text(pt.title, 80) || "Points table",
      rows: pt.rows.slice(0, MAX_TABLE_ROWS).flatMap((raw) => {
        const row = raw as Record<string, unknown>;
        const team = text(row?.team, 80);
        if (!team) return [];
        return [
          {
            team,
            short: text(row.short, 12) ?? null,
            played: num(row.played) ?? 0,
            won: num(row.won) ?? 0,
            lost: num(row.lost) ?? 0,
            tied: num(row.tied) ?? null,
            noResult: num(row.noResult) ?? null,
            points: num(row.points) ?? 0,
            nrr: num(row.nrr) ?? null,
            highlight: row.highlight === true,
          },
        ];
      }),
    };
  }
  const leaderboard = leaderboardOf(r.leaderboard);
  if (leaderboard) out.leaderboard = leaderboard;
  const mostWickets = leaderboardOf(r.mostWickets);
  if (mostWickets) out.mostWickets = mostWickets;
  const fx = r.nextFixture as Record<string, unknown> | null | undefined;
  const team1 = text(fx?.team1, 80);
  const team2 = text(fx?.team2, 80);
  if (fx && team1 && team2) {
    const url = (u: unknown) =>
      typeof u === "string" && /^https?:\/\//.test(u) ? u.slice(0, 500) : null;
    out.nextFixture = {
      title: text(fx.title, 80) ?? null,
      team1,
      team1Short: text(fx.team1Short, 12) ?? null,
      team1Logo: url(fx.team1Logo),
      team2,
      team2Short: text(fx.team2Short, 12) ?? null,
      team2Logo: url(fx.team2Logo),
      startsAt: text(fx.startsAt, 40) ?? null,
      venue: text(fx.venue, 120) ?? null,
      round: text(fx.round, 60) ?? null,
    };
  }
  const series = seriesOf(r.series);
  if (series) out.series = series;
  return out;
}

/** How long the producer's card or view may be asked to stay. */
const LONGEST_PICTURE_MS = 30 * 60 * 1000;

/** `durationMs` of a card or view as the time it goes; absent: it stays. */
const untilOf = (cmd: OverlayCommandInput, now: number): number | null =>
  typeof cmd.durationMs === "number" &&
  Number.isFinite(cmd.durationMs) &&
  cmd.durationMs > 0
    ? now + clamp(Math.round(cmd.durationMs), 1000, LONGEST_PICTURE_MS)
    : null;

/**
 * The scene fields a command sets, validated (`now`: server time in ms);
 * null when it sets none.
 */
export function scenePatchOf(
  cmd: OverlayCommandInput,
  now: number,
): Partial<OverlayScene> | null {
  switch (cmd.type) {
    case "SET_THEME":
      return typeof cmd.theme === "string"
        ? { theme: resolveOverlayTheme(cmd.theme) }
        : null;
    case "SET_LAYOUT":
      return isOneOf(LAYOUTS, cmd.layout) ? { layout: cmd.layout } : null;
    case "TOGGLE_BUG":
      return typeof cmd.visible === "boolean" ? { showBug: cmd.visible } : null;
    case "SET_SPONSOR": {
      const sponsor = text(cmd.sponsorText, 80);
      return sponsor === undefined ? null : { sponsor: sponsor.trim() };
    }
    case "SET_SPONSORS": {
      const sponsors = sponsorsOf(cmd.sponsors);
      return sponsors ? { sponsors } : null;
    }
    case "TOGGLE_TICKER": {
      const patch: Partial<OverlayScene> = {};
      if (typeof cmd.visible === "boolean") patch.tickerVisible = cmd.visible;
      const t = text(cmd.tickerText);
      if (t !== undefined) patch.tickerText = t.trim();
      return Object.keys(patch).length ? patch : null;
    }
    case "SET_TICKER_TEXT": {
      const t = text(cmd.tickerText);
      return t === undefined ? null : { tickerText: t.trim() };
    }
    case "SET_COLOURS": {
      if (cmd.colours === null) return { colours: null };
      const colours = coloursOf(cmd.colours);
      return colours ? { colours } : null;
    }
    case "SET_CUSTOM_COLORS": {
      const colours = coloursOf(cmd.customColors);
      return colours ? { colours } : null;
    }
    case "SET_MARGIN_OFFSET":
      return typeof cmd.marginOffsetPx === "number" &&
        Number.isFinite(cmd.marginOffsetPx)
        ? { marginOffsetPx: clamp(Math.round(cmd.marginOffsetPx), 0, 200) }
        : null;
    case "TOGGLE_AUDIO": {
      const patch: Partial<OverlayScene> = {};
      if (typeof cmd.audioEnabled === "boolean") patch.sound = cmd.audioEnabled;
      if (
        typeof cmd.audioVolume === "number" &&
        Number.isFinite(cmd.audioVolume)
      ) {
        patch.volume = clamp(cmd.audioVolume, 0, 1);
      }
      return Object.keys(patch).length ? patch : null;
    }
    case "SET_BROADCAST_VIEW":
      if (cmd.broadcastView === null) return { view: null };
      return isOneOf(VIEW_IDS, cmd.broadcastView)
        ? { view: cmd.broadcastView, card: "none", until: untilOf(cmd, now) }
        : null;
    case "SHOW_CARD":
      return isOneOf(CARDS, cmd.card)
        ? { card: cmd.card, view: null, until: untilOf(cmd, now) }
        : null;
    case "HIDE_CARD":
      return { card: "none" };
    case "SHOW_STRAP":
      return cmd.alone ? { card: "none", view: null } : null;
    case "SET_REPLAY_SCENE": {
      const scene = text(cmd.replayScene, 80);
      return scene === undefined ? null : { replayScene: scene.trim() };
    }
    case "SET_HOLD":
      if (cmd.hold === null) return { hold: null };
      return isOneOf(HOLDS, cmd.hold) ? { hold: cmd.hold } : null;
    case "PANIC_CLEAR":
      return { view: null, card: "none", hold: null };
    default:
      return null;
  }
}

/**
 * Everything a command changes in the overlay state, validated (`now`:
 * server time in ms); null when it changes nothing.
 */
export function overlayPatchOf(
  cmd: OverlayCommandInput,
  now: number,
): OverlayStatePatch | null {
  const patch: OverlayStatePatch = {};
  const scene = scenePatchOf(cmd, now);
  if (scene) patch.scene = scene;
  switch (cmd.type) {
    case "TRIGGER_STING":
      if (!isOneOf(STING_KINDS, cmd.stingType)) return null;
      patch.cue = {
        id: text(cmd.id, 64) || `cue-${now}`,
        kind: cmd.stingType,
        at: now,
      };
      break;
    case "SHOW_STRAP": {
      const strap = strapOf(cmd.strap, now);
      if (!strap) return null;
      patch.strap = strap;
      break;
    }
    case "HIDE_STRAP":
      patch.strap = null;
      patch.cleared = { strap: now };
      break;
    case "HIDE_CARD":
      patch.cleared = { card: now };
      break;
    case "SET_BROADCAST_VIEW":
      if (patch.scene?.view === null) patch.cleared = { view: now };
      else if (cmd.alone && patch.scene) patch.strap = null;
      break;
    case "SET_AUTO": {
      const auto = autoRulesOf(cmd.auto);
      if (!auto) return null;
      patch.auto = auto;
      if (cmd.only === true) patch.only = true;
      break;
    }
    case "NEXT_SPONSOR":
      patch.nextSponsor = true;
      break;
    case "SET_SNAPSHOTS": {
      const snapshots = snapshotsOf(cmd.snapshots);
      if (snapshots === undefined) return null;
      patch.snapshots = snapshots;
      break;
    }
    case "PANIC_CLEAR":
      patch.strap = null;
      patch.cue = null;
      patch.cleared = Object.fromEntries(
        CLEARABLE_LAYERS.map((layer) => [layer, now]),
      );
      break;
  }
  return Object.keys(patch).length ? patch : null;
}

/** Two take-offs within this time are about whatever comes by itself, */
const REST_MS = 60_000;
/** but within this it is one: pressed twice, or by two people at once. */
const ONE_PRESS_MS = 3_000;

/**
 * The stamps a take-off leaves in the state it finds (`before`): the second
 * in a row, with nothing of the producer's own there, stamps `rest` too.
 */
export function takenOff(
  before: OverlayStateDoc | null,
  cleared: OverlayCleared,
  now: number,
): OverlayCleared {
  const scene = sceneAt(sceneOf({}, before?.scene), now);
  // A card and a view have the same place.
  const picture = "card" in cleared || "view" in cleared;
  const strap = "strap" in cleared;
  const own =
    (picture && (scene.card !== "none" || !!scene.view)) ||
    (strap && !!strapOnAir(before, now));
  const { card = 0, view = 0, strap: line = 0 } = before?.cleared ?? {};
  const since = now - Math.max(picture ? Math.max(card, view) : 0, strap ? line : 0);
  return !own && since >= ONE_PRESS_MS && since < REST_MS ? { ...cleared, rest: now } : cleared;
}

/** The rules a command leaves: one that is changed joins the others as they are by then, whoever set those. */
export const rulesAfter = (before: OverlayStateDoc | null, { auto, only }: OverlayStatePatch): AutoRules | undefined =>
  only ? { ...autoRulesIn(before), ...auto } : auto;

/**
 * The state after a command, as the server stores it (the demo match's
 * control room applies its commands with this instead).
 */
export function applyOverlayPatch(
  doc: OverlayStateDoc | null,
  patch: OverlayStatePatch,
  commandId: string | null,
  now: number,
): OverlayStateDoc {
  const base: OverlayStateDoc = doc ?? {
    match_id: "",
    version: 0,
    last_command_id: null,
    at: now,
    scene: {},
    strap: null,
    cue: null,
  };
  return {
    ...base,
    version: base.version + 1,
    last_command_id: commandId,
    at: now,
    scene: {
      ...base.scene,
      ...(patch.scene ?? {}),
      ...(patch.nextSponsor
        ? { sponsorIndex: (base.scene.sponsorIndex ?? 0) + 1 }
        : {}),
    },
    ...(patch.strap !== undefined ? { strap: patch.strap } : {}),
    ...(patch.cue !== undefined ? { cue: patch.cue } : {}),
    ...(patch.auto !== undefined ? { auto: rulesAfter(doc, patch) } : {}),
    ...(patch.snapshots !== undefined ? { snapshots: patch.snapshots } : {}),
    ...(patch.cleared
      ? { cleared: { ...base.cleared, ...takenOff(doc, patch.cleared, now) } }
      : {}),
  };
}

/** A stored overlay state (anything may be missing or stale), validated. */
export function parseOverlayState(raw: unknown): OverlayStateDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const at = typeof r.at === "number" ? r.at : 0;
  const strapAt =
    r.strap && typeof (r.strap as StoredStrap).at === "number"
      ? (r.strap as StoredStrap).at
      : at;
  const cue = r.cue as OverlayCue | null | undefined;
  return {
    match_id: typeof r.match_id === "string" ? r.match_id : "",
    version: typeof r.version === "number" ? r.version : 0,
    last_command_id:
      typeof r.last_command_id === "string" ? r.last_command_id : null,
    at,
    scene: parseScene(r.scene),
    auto: autoRulesOf(r.auto),
    strap: strapOf(r.strap, strapAt) ?? null,
    cue:
      cue &&
      typeof cue.id === "string" &&
      isOneOf(STING_KINDS, cue.kind) &&
      typeof cue.at === "number"
        ? { id: cue.id, kind: cue.kind, at: cue.at }
        : null,
    ...(r.snapshots !== undefined
      ? { snapshots: snapshotsOf(r.snapshots) ?? null }
      : {}),
    ...(r.cleared && typeof r.cleared === "object"
      ? { cleared: clearedOf(r.cleared as Record<string, unknown>) }
      : {}),
  };
}

function clearedOf(r: Record<string, unknown>): OverlayCleared {
  const out: OverlayCleared = {};
  for (const layer of [...CLEARABLE_LAYERS, "rest"] as const) {
    const at = num(r[layer]);
    if (at !== undefined) out[layer] = at;
  }
  return out;
}

function parseScene(raw: unknown): Partial<OverlayScene> {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<OverlayScene> = {};
  if (r.view === null || isOneOf(VIEW_IDS, r.view)) out.view = r.view;
  if (isOneOf(LAYOUTS, r.layout)) out.layout = r.layout;
  if (typeof r.theme === "string") out.theme = resolveOverlayTheme(r.theme);
  if (typeof r.showBug === "boolean") out.showBug = r.showBug;
  if (typeof r.sound === "boolean") out.sound = r.sound;
  if (typeof r.volume === "number") out.volume = clamp(r.volume, 0, 1);
  if (typeof r.marginOffsetPx === "number") {
    out.marginOffsetPx = clamp(r.marginOffsetPx, 0, 200);
  }
  if (typeof r.tickerVisible === "boolean") out.tickerVisible = r.tickerVisible;
  const ticker = text(r.tickerText);
  if (ticker !== undefined) out.tickerText = ticker;
  const sponsor = text(r.sponsor, 80);
  if (sponsor !== undefined) out.sponsor = sponsor;
  const sponsors = sponsorsOf(r.sponsors);
  if (sponsors) out.sponsors = sponsors;
  if (typeof r.sponsorIndex === "number" && Number.isFinite(r.sponsorIndex)) {
    out.sponsorIndex = Math.max(0, Math.floor(r.sponsorIndex));
  }
  // The former "Custom" look was its two colours: they go on.
  const colours =
    r.colours === null
      ? null
      : (coloursOf(r.colours) ??
        (r.theme === "custom" ? coloursOf(r.customColors) : undefined));
  if (colours !== undefined) out.colours = colours;
  if (isOneOf(CARDS, r.card)) out.card = r.card;
  // One at a time, whatever was stored before that was so.
  if (out.card && out.card !== "none") out.view = null;
  if (typeof r.until === "number" && Number.isFinite(r.until)) out.until = r.until;
  const replayScene = text(r.replayScene, 80);
  if (replayScene !== undefined) out.replayScene = replayScene;
  if (r.hold === null || isOneOf(HOLDS, r.hold)) out.hold = r.hold;
  return out;
}

/** Starting values an overlay link may carry (`?theme=&layout=&sponsor=`). */
export interface SceneUrlParams {
  layout?: string;
  theme?: string;
  sponsor?: string;
}

/**
 * The scene on air: the defaults, the link's settings, then what the
 * control room set (which wins: it is what the producer sees).
 */
export function sceneOf(
  params: SceneUrlParams,
  stored: Partial<OverlayScene> | null | undefined,
): OverlayScene {
  const scene: OverlayScene = { ...DEFAULT_SCENE };
  if (isOneOf(LAYOUTS, params.layout)) scene.layout = params.layout;
  if (params.theme) scene.theme = resolveOverlayTheme(params.theme);
  const sponsor = text(params.sponsor, 80)?.trim();
  if (sponsor) scene.sponsor = sponsor;
  return { ...scene, ...(stored ?? {}) };
}

/** The automatic-graphics rules in force (old rule ids included). */
export function autoRulesIn(doc: OverlayStateDoc | null): AutoRules {
  return resolveAutoRules(doc?.auto);
}

/**
 * Whether every automatic graphic is on (the setup flow's "Automatic").
 * Replays are not counted: they wait for OBS to be set up.
 */
export function isAutomatic(doc: OverlayStateDoc | null): boolean {
  const rules = autoRulesIn(doc);
  return AUTO_RULE_IDS.filter((id) => !isReplayRule(id)).every(
    (id) => rules[id]?.on,
  );
}

/** "Automatic": every graphic on, replays as they were. */
export function automaticRules(current: AutoRules = DEFAULT_AUTO_RULES): AutoRules {
  return Object.fromEntries(
    AUTO_RULE_IDS.map((id) => [
      id,
      isReplayRule(id)
        ? (current[id] ?? DEFAULT_AUTO_RULES[id]!)
        : { ...(current[id] ?? DEFAULT_AUTO_RULES[id]!), on: true },
    ]),
  );
}

/**
 * When the producer's card or view goes by itself, in server time; null: it
 * stays until taken off, or there is none.
 */
export const pictureEndsAt = (
  scene: Pick<OverlayScene, "card" | "view" | "until">,
): number | null =>
  scene.card !== "none" || scene.view ? scene.until : null;

/** The scene at server time `now`: a card or view whose time is up is off. */
export function sceneAt(scene: OverlayScene, now: number): OverlayScene {
  const ends = pictureEndsAt(scene);
  return ends !== null && now >= ends
    ? { ...scene, card: "none", view: null }
    : scene;
}

/** How long an event card may be replayed after it was sent. */
export const CUE_REPLAY_MS = 10_000;

/** When the stored lower third goes by itself, in server time; null: it stays until taken off (or there is none). */
export function strapEndsAt(doc: OverlayStateDoc | null): number | null {
  const strap = doc?.strap;
  const duration = strap?.durationMs ?? 8000;
  return strap && duration > 0 ? strap.at + duration : null;
}

/** The stored lower third, if it is still on air at server time `now`. */
export function strapOnAir(
  doc: OverlayStateDoc | null,
  now: number,
): StoredStrap | null {
  const ends = strapEndsAt(doc);
  return ends === null || now < ends ? (doc?.strap ?? null) : null;
}
