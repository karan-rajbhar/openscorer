/**
 * What a producer can put on the picture by hand: one list for the control
 * room and the app, with each thing in it once. The graphics themselves say
 * whether it has anything to show (`~/components/overlay/graphics`); here are
 * its name, why it cannot be shown, and what shows it and takes it off.
 * No web parts here.
 */

import { VIEWS, viewAvailable } from "~/components/overlay/graphics";
import {
  playerInSlot,
  type PlayerSlot,
} from "~/components/overlay/packages/shared/facts";
import type {
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  LowerThirdStrapType,
  OverlaySnapshots,
  PresentationCardType,
} from "~/components/overlay/types";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import type { Match } from "~/lib/match-types";
import {
  pictureEndsAt,
  sceneAt,
  sceneOf,
  strapEndsAt,
  strapOnAir,
  type OverlayStateDoc,
  type SceneLayout,
  type StingKind,
} from "~/lib/overlay-state";
import { presentationCardAvailable } from "./card-data";
import { strapAvailable } from "./strap-text";

/** Where the score bar sits. */
export const LAYOUTS: Array<{ id: SceneLayout; label: string }> = [
  { id: "bottom", label: "Bottom" },
  { id: "top", label: "Top" },
  { id: "compact", label: "Corner" },
];

/** Over the whole picture, one line by the score bar, or a big moment that plays once. */
export type DeskKind = "full" | "line" | "moment";
export const KIND_SAYS: Record<DeskKind, string> = { full: "Over the whole picture", line: "A line by the score", moment: "Plays once" };

/** Long enough to read it. */
export const FULL_MS = 20_000;
export const LINE_MS = 8_000;

type Card = Exclude<PresentationCardType, "none">;
/** What goes up, by the layer of the picture that it is on. */
type Put =
  | `view:${BroadcastViewId}`
  | `card:${Card}`
  | `strap:${LowerThirdStrapType}`
  | `sting:${StingKind}`;

interface Entry {
  id: string;
  label: string;
  /**
   * The first is what is shown. The others are the same thing under the names
   * it has in stored states, older apps and a Stream Deck.
   */
  puts: [Put, ...Put[]];
  /** Said while it has nothing to show: true at every hour of a match. */
  why?: string;
  /** Its key in the control room. */
  shortcut?: string;
  /** A pause has no length: it is there until somebody takes it off. */
  stays?: true;
  who?: (live: LiveMatchState) => string | null | undefined;
}

interface Part {
  /** A heading of its own inside the group. */
  title: string | null;
  entries: Entry[];
}

const NOT_STARTED = "The match has not started";
const NO_TOURNAMENT = "This match is in no tournament";
const NO_PLAYERS = "No players are picked yet";
const FIRST_OVER = "Once an over is bowled";

const PLAYERS: { id: string; slot: PlayerSlot; label: string; why: string; now: Entry["puts"]; shortcut?: string; career: Put; series: Put }[] = [
  { id: "batsman", slot: "striker", label: "Batter on strike", why: "Nobody is on strike", now: ["view:16", "strap:batsman"], shortcut: "B", career: "view:24", series: "view:36" },
  { id: "non_striker", slot: "non_striker", label: "Other batter", why: "Nobody is at the other end", now: ["view:17"], career: "view:25", series: "view:37" },
  { id: "bowler", slot: "bowler", label: "Bowler", why: "Nobody is bowling now", now: ["view:18", "strap:bowler"], shortcut: "O", career: "view:26", series: "view:38" },
  { id: "last_wicket", slot: "last_out", label: "Last one out", why: "No wicket has fallen yet", now: ["view:19", "strap:last_wicket"], shortcut: "L", career: "view:27", series: "view:39" },
];

const players = (title: string | null, id: string, puts: (p: (typeof PLAYERS)[number]) => Entry["puts"]): Part => ({
  title,
  entries: PLAYERS.map((p) => ({
    id: `${id}${p.id}`,
    label: p.label,
    puts: puts(p),
    why: p.why,
    ...(title === null && p.shortcut ? { shortcut: p.shortcut } : {}),
    who: (live) => playerInSlot(live, p.slot).name,
  })),
});

const group = (id: string, title: string, entries: Entry[]) => ({
  id,
  title,
  parts: [{ title: null, entries }] as Part[],
});

/** What is used most comes first: a laptop shows that much without scrolling. */
export const DESK: { id: string; title: string; parts: Part[] }[] = [
  {
    id: "players",
    title: "Players",
    parts: [
      players(null, "", (p) => p.now),
      players("Career", "career_", (p) => [p.career]),
      players("This tournament", "series_", (p) => [p.series]),
    ],
  },
  group("scorecards", "Scorecards", [
    { id: "scorecard", label: "Scorecard", puts: ["card:scorecard"], why: NOT_STARTED },
    { id: "batting_1", label: "Batting, 1st innings", puts: ["view:2"], why: NOT_STARTED },
    { id: "bowling_1", label: "Bowling, 1st innings", puts: ["view:3"], why: NOT_STARTED },
    { id: "batting_2", label: "Batting, 2nd innings", puts: ["view:4"], why: "No 2nd innings yet" },
    { id: "bowling_2", label: "Bowling, 2nd innings", puts: ["view:5"], why: "No 2nd innings yet" },
    { id: "fall_of_wickets", label: "Fall of wickets", puts: ["view:45"], why: "No wicket has fallen yet" },
    // The line about it comes by itself between overs: by hand it is the card.
    { id: "partnership", label: "Partnership", puts: ["view:23", "card:partnership", "strap:partnership"], why: "No pair is batting now", shortcut: "P" },
    { id: "over_summary", label: "This over", puts: ["card:over_summary", "strap:over_end"], why: "No ball in this over yet" },
    { id: "summary", label: "Both innings", puts: ["view:8"], why: NOT_STARTED },
  ]),
  group("match", "The match", [
    { id: "intro", label: "Match intro", puts: ["view:13"], why: "The teams are not known yet" },
    { id: "toss", label: "Toss", puts: ["card:toss"], why: "No toss yet" },
    { id: "playing_xi", label: "Both teams", puts: ["card:playing_xi"], why: NO_PLAYERS },
    { id: "team_1", label: "Team 1", puts: ["view:6"], why: NO_PLAYERS, who: (live) => live.team1_name },
    { id: "team_2", label: "Team 2", puts: ["view:7"], why: NO_PLAYERS, who: (live) => live.team2_name },
    { id: "target", label: "Runs needed", puts: ["strap:target"], why: "Nobody is chasing now", shortcut: "T" },
    { id: "win_predictor", label: "Win predictor", puts: ["view:42", "strap:win_predictor"], why: "No estimate at this point", shortcut: "E" },
    { id: "powerplay", label: "Powerplay", puts: ["strap:powerplay"], why: "No powerplay now", shortcut: "Y" },
    { id: "commentary", label: "The scorer's note", puts: ["strap:commentary"], why: "None on the last ball", shortcut: "C" },
    { id: "result", label: "Result", puts: ["card:result"], why: "There is no result yet" },
    { id: "player_of_the_match", label: "Player of the match", puts: ["view:29"], why: "Nobody is chosen yet" },
  ]),
  group("charts", "Charts", [
    { id: "runs_per_over", label: "Runs per over", puts: ["view:21"], why: FIRST_OVER },
    { id: "worm", label: "Worm", puts: ["view:22"], why: FIRST_OVER },
    { id: "run_rates", label: "Run rates", puts: ["view:41"], why: FIRST_OVER },
    { id: "comparison", label: "At this stage", puts: ["view:48"], why: "Once the 2nd innings starts" },
    { id: "wagon_wheel", label: "Wagon wheel", puts: ["view:40"], why: "Nobody on strike has runs yet", who: (live) => live.striker_name },
  ]),
  group("tournament", "Tournament", [
    { id: "points_table", label: "Points table", puts: ["view:20"], why: "Nothing in the table yet" },
    { id: "leaders", label: "Most runs", puts: ["view:43"], why: "No runs in the tournament yet" },
    { id: "most_wickets", label: "Most wickets", puts: ["view:47"], why: "No wickets in the tournament yet" },
    { id: "next_match", label: "Next match", puts: ["view:44"], why: "No other match is planned" },
  ]),
  group("breaks", "Breaks", [
    { id: "drinks", label: "Drinks break", puts: ["strap:drinks", "view:15"], stays: true },
    { id: "rain_delay", label: "Rain has stopped play", puts: ["strap:rain_delay", "view:28"], stays: true },
    { id: "timeout", label: "Time out", puts: ["strap:timeout"], stays: true },
    { id: "innings_break", label: "Innings break", puts: ["view:14", "strap:innings_break"], why: "The 1st innings is not over yet" },
  ]),
  group("moments", "Big moments", [
    { id: "four", label: "Four", puts: ["sting:four"], shortcut: "4" },
    { id: "six", label: "Six", puts: ["sting:six"], shortcut: "6" },
    { id: "wicket", label: "Wicket", puts: ["sting:wicket"], shortcut: "W" },
    { id: "milestone", label: "Fifty or hundred", puts: ["sting:milestone"], why: "Nobody on strike has fifty runs", shortcut: "M" },
    { id: "free_hit", label: "Free hit", puts: ["sting:free_hit"], shortcut: "F" },
  ]),
  group("sponsors", "Sponsors", [
    { id: "our_sponsors", label: "Our sponsors", puts: ["view:46"], why: "No logos on the stream" },
  ]),
];

/** What the list is asked with. */
export interface DeskNow {
  doc: OverlayStateDoc | null;
  /** The server's time (ms), which is what goes by itself goes by. */
  now: number;
  /** null: nothing is scored yet. */
  live: LiveMatchState | null;
  match: Match | null;
  /** The tournament's tables; undefined: only the stream has read them. */
  tables?: OverlaySnapshots | null;
}

/** One of the things of the list, as it is now. */
export interface DeskKey {
  id: string;
  /** Under the heading of its part. */
  label: string;
  /** Where that heading is not beside it. */
  name: string;
  /** Whom it is about now, where the label does not say so. */
  who: string | null;
  kind: DeskKind;
  shortcut: string | null;
  /** It is there until somebody takes it off, however it is shown. */
  stays: boolean;
  /** Why it cannot be shown now; null: it can. */
  why: string | null;
  /** What takes it off; null: it is not up. */
  hide: OverlayCommand | null;
  /** What shows it: for its own time, for `ms`, or (null) until it is taken off. */
  show: (ms?: number | null) => OverlayCommand;
}

const SIZE = new Map(VIEWS.map((v) => [v.id, v.size]));

type Apart =
  | ["view", BroadcastViewId]
  | ["card", Card]
  | ["strap", LowerThirdStrapType]
  | ["sting", StingKind];
const apart = (put: Put) => put.split(":") as Apart;

function kindOf(put: Put): DeskKind {
  const [layer, what] = apart(put);
  if (layer === "sting") return "moment";
  return layer === "card" || (layer === "view" && SIZE.get(what) === "full") ? "full" : "line";
}

/**
 * A line by the score bar, `ms` long (null: until it is taken off). What would
 * hide it goes: the latest tap is what one sees.
 */
export const lineCommand = (type: LowerThirdStrapType, ms: number | null, words = ""): OverlayCommand => ({
  type: "SHOW_STRAP",
  strap: { id: `${type}-${Date.now()}`, type, title: words.trim(), durationMs: ms ?? -1 },
  alone: true,
});

export const TEST_SAYS = "The score is on your stream";
/** Who streams from the phone in their hand has to open the other app first. */
export const TEST_SECONDS = 60;
export const testLine = (): OverlayCommand => {
  const line = lineCommand("custom", TEST_SECONDS * 1000, TEST_SAYS);
  return { ...line, strap: { ...line.strap!, badge: "Test" } };
};

function showCommand({ puts, stays }: Entry, ms?: number | null): OverlayCommand {
  const kind = kindOf(puts[0]);
  const time = stays ? null : ms === undefined ? (kind === "full" ? FULL_MS : LINE_MS) : ms;
  const [layer, what] = apart(puts[0]);
  const lasts = time === null ? {} : { durationMs: time };
  switch (layer) {
    case "sting":
      return { type: "TRIGGER_STING", stingType: what };
    case "strap":
      return lineCommand(what, time);
    case "card":
      return { type: "SHOW_CARD", card: what, ...lasts };
    case "view":
      return { type: "SET_BROADCAST_VIEW", broadcastView: what, ...lasts, ...(kind === "line" ? { alone: true } : {}) };
  }
}

const HIDE: Record<Exclude<Apart[0], "sting">, OverlayCommand> = {
  view: { type: "SET_BROADCAST_VIEW", broadcastView: null },
  card: { type: "HIDE_CARD" },
  strap: { type: "HIDE_STRAP" },
};

/** What is up, layer by layer, what covers the others first. */
function upNow({ doc, now }: DeskNow) {
  const scene = sceneAt(sceneOf({}, doc?.scene), now);
  const strap = strapOnAir(doc, now);
  const card: Put | null = scene.card !== "none" ? `card:${scene.card}` : null;
  const view: Put | null = scene.view ? `view:${scene.view}` : null;
  const line: Put | null = strap ? `strap:${strap.type}` : null;
  const picture = card ?? view;
  const puts: (Put | null)[] = picture && kindOf(picture) === "line" ? [line, picture] : [picture, line];
  return {
    puts: puts.filter((p) => p !== null),
    pictureEnds: pictureEndsAt(scene),
    strap,
  };
}

/** Why it cannot be shown now; null: it can. */
function whyNot({ puts, why = "" }: Entry, { doc, live, match, tables }: DeskNow): string | null {
  const [layer, what] = apart(puts[0]);
  if (layer === "sting") return what === "milestone" && (live?.striker_runs ?? 0) < 50 ? why : null;
  // Without a live score the picture is empty.
  if (!live) return NOT_STARTED;
  if (layer === "strap") return strapAvailable(what, live) ? null : why;
  if (layer === "card") return presentationCardAvailable(what, live, match) ? null : why;
  const snapshots = { ...tables, ...doc?.snapshots };
  if (viewAvailable(what, { state: live, match, snapshots, sponsors: doc?.scene.sponsors })) return null;
  const player = PLAYERS.find((p) => p.series === puts[0]);
  if (!player && !OF_A_TOURNAMENT.has(what)) return why;
  if (player && !playerInSlot(live, player.slot).id) return why;
  if (!match?.tournament_id && !match?.tournament) return NO_TOURNAMENT;
  return tables === undefined ? null : player ? "No figures there yet" : why;
}
const OF_A_TOURNAMENT = new Set<BroadcastViewId>(["20", "43", "47", "44"]);

/** All of it always, in the same order: a hand finds it without looking. */
export function deskOf(at: DeskNow): { id: string; title: string; parts: { title: string | null; keys: DeskKey[] }[] }[] {
  const { puts: up } = upNow(at);
  return DESK.map(({ id, title, parts }) => ({
    id,
    title,
    parts: parts.map((part) => ({
      title: part.title,
      keys: part.entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        name: nameOf(part, entry),
        who: (at.live && entry.who?.(at.live)) || null,
        kind: kindOf(entry.puts[0]),
        shortcut: entry.shortcut ?? null,
        stays: entry.stays ?? false,
        why: whyNot(entry, at),
        hide: hideOf(up.find((p) => entry.puts.includes(p))),
        show: (ms) => showCommand(entry, ms),
      })),
    })),
  }));
}

const hideOf = (put: Put | undefined): OverlayCommand | null => {
  const layer = put && apart(put)[0];
  return layer && layer !== "sting" ? HIDE[layer] : null;
};
const nameOf = (part: Part, { label }: Entry) =>
  part.title ? `${label}, ${part.title.toLowerCase()}` : label;

/** Something on the picture beside the score. */
export interface OnAir {
  /** Its key in the list; null: it has none there. */
  id: string | null;
  name: string;
  kind: "full" | "line";
  /** The words somebody wrote for it. */
  words: string | null;
  /** Why it shows nothing just now; null: it does. */
  why: string | null;
  /** When it goes by itself, in server time (ms); null: it stays, or only the stream knows. */
  ends: number | null;
  /** Nobody put it up. */
  byItself: boolean;
  hide: OverlayCommand;
}

/** What there is no key for. */
const OTHERS: Partial<Record<LowerThirdStrapType, string>> = {
  custom: "Your own words",
  message: "Your own words",
  new_batter: "New batter",
  new_bowler: "New bowler",
};

/** Its place in the list. */
function entryOf(put: Put): [Part, Entry] | null {
  for (const { parts } of DESK)
    for (const part of parts)
      for (const entry of part.entries) if (entry.puts.includes(put)) return [part, entry];
  return null;
}

/**
 * What was put up and is still there, what covers the others first. What came
 * by itself only a page that draws the stream can say: `seen` is what it draws.
 */
export function onAir(at: DeskNow, seen?: { card: PresentationCardType; view?: BroadcastViewId | null; strap: ActiveLowerThirdStrap | null }): OnAir[] {
  const { puts, pictureEnds, strap } = upNow(at);
  const row = (put: Put, line: ActiveLowerThirdStrap | null, byItself: boolean): OnAir[] => {
    const hide = hideOf(put)!;
    const ends = byItself ? null : line ? strapEndsAt(at.doc) : pictureEnds;
    const known = entryOf(put);
    if (known) return [{ id: known[1].id, name: nameOf(...known), kind: kindOf(put) as OnAir["kind"], words: null, why: whyNot(known[1], at), ends, byItself, hide }];
    // A number that draws nothing any more.
    if (!line) return [];
    return [{ id: null, name: OTHERS[line.type] ?? "A line", kind: "line", words: line.title || line.customText || null, why: null, ends, byItself, hide }];
  };
  const drawn: Put[] = seen
    ? [
        ...(seen.card !== "none" ? [`card:${seen.card}` as const] : []),
        ...(seen.view ? [`view:${seen.view}` as const] : []),
        ...(seen.strap ? [`strap:${seen.strap.type}` as const] : []),
      ]
    : [];
  return [
    ...drawn.filter((put) => !puts.includes(put)).flatMap((put) => row(put, put.startsWith("strap:") ? seen!.strap : null, true)),
    ...puts.flatMap((put) => row(put, put.startsWith("strap:") ? strap : null, false)),
  ];
}
