import type { LiveMatchState } from "~/components/overlay/types";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import type { Match } from "~/lib/match-types";
import { CARDS, NOTICES, presentationCardAvailable, STRAPS } from "~/lib/overlay/desk";
import { strapAvailable } from "~/lib/overlay/strap-text";
import { sceneOf, strapEndsAt, strapOnAir, type OverlayStateDoc } from "~/lib/overlay-state";
import { byThemselves } from "./on-air";

/**
 * The remote for a stream's graphics in words: what is on the picture now, and
 * what each key shows. `now` is the server's time, as that is what a line goes
 * by. No phone code: tested in `src/lib/app-streams`.
 */

type Doc = OverlayStateDoc | null;

export const HELD = "The stream holds the score";
export const LET_GO = "Let it go on";
export const letGo: OverlayCommand = { type: "SET_HOLD", hold: null };

/** Gone by themselves, as long as in the control room. `why`: what is said while there is nothing to show, true at every hour of a match. */
const LINES = [
  { type: "batsman", label: "Batter on strike", why: "Nobody is on strike" },
  { type: "bowler", label: "Bowler", why: "Nobody is bowling now" },
  { type: "partnership", label: "Partnership", why: "No pair is batting now" },
  { type: "target", label: "Runs needed", why: "Nobody is chasing now" },
  { type: "last_wicket", label: "Last wicket", why: "No wicket has fallen yet" },
] as const;
const LINE_MS = 8_000;

/** Over the whole picture, until somebody takes them off. */
const WHOLE = [
  { id: "scorecard", label: "Scorecard", why: "The match has not started" },
  { id: "over_summary", label: "This over", why: "No ball in this over yet" },
  { id: "toss", label: "Toss", why: "No toss yet" },
  { id: "playing_xi", label: "Teams", why: "No players are picked yet" },
  { id: "result", label: "Result", why: "There is no result yet" },
] as const;

/** What only the website shows is called as there. */
const LINE_NAMES = new Map<string, string>([...NOTICES, ...STRAPS, ...LINES].map(({ type, label }) => [type, label]));
const CARD_NAMES = new Map<string, string>([...CARDS, ...WHOLE].map(({ id, label }) => [id, label]));
/** One that is up may have nothing to show for now. */
const WHY = new Map<string, string>([...LINES.map(({ type, why }) => [type, why] as const), ...WHOLE.map(({ id, why }) => [id, why] as const)]);

const HOLD_LOOKS = { card: 'It says "Score being updated"', clean: "It shows no graphics at all", black: "The whole picture is black" };
const STAYS = "Stays until you take it off";
const TAKE_OFF = "Take it off";

export interface On {
  title: string;
  note: string;
  /** The key that ends it, and what that sends. */
  off: string;
  command: OverlayCommand;
}

/** All that is on the picture beside the score, what matters most first. What comes by itself is not known here: only the stream's own page puts it up. */
export function onPicture(doc: Doc, now: number, live: LiveMatchState | null, match: Match): On[] {
  const { hold, card, view, showBug } = sceneOf({}, doc?.scene);
  const line = strapOnAir(doc, now);
  const on: On[] = [];
  if (hold) on.push({ title: HELD, note: HOLD_LOOKS[hold], off: LET_GO, command: letGo });
  if (card !== "none") on.push({ title: CARD_NAMES.get(card) ?? card, note: (live && !presentationCardAvailable(card, live, match) && WHY.get(card)) || STAYS, off: TAKE_OFF, command: { type: "HIDE_CARD" } });
  // Drawn in the place of the score, and hidden with it.
  if (view && showBug) on.push({ title: "Another graphic", note: STAYS, off: TAKE_OFF, command: { type: "SET_BROADCAST_VIEW", broadcastView: null } });
  if (line) {
    const own = line.type === "custom" || line.type === "message";
    const note = own ? `"${line.title}"` : strapEndsAt(doc) === null ? STAYS : "Goes by itself after a few seconds";
    on.push({ title: own ? "Your own words" : (LINE_NAMES.get(line.type) ?? "Another line"), note, off: TAKE_OFF, command: { type: "HIDE_STRAP" } });
  }
  if (!showBug) on.push({ title: "The score is hidden", note: "Somebody hid it", off: "Show the score", command: { type: "TOGGLE_BUG", visible: true } });
  return on;
}

/** What the picture shows now, for the top of the page. */
export function inWords(on: On[], doc: Doc): { title: string; note: string | null } {
  const [first, ...others] = on;
  if (!first) return { title: "Only the score", note: byThemselves(doc) === "all" ? "Fours, sixes and wickets come by themselves" : null };
  return { title: first.title, note: others.length ? `${first.note}. Also: ${others.map((o) => o.title).join(", ")}` : first.note };
}

export interface RemoteKey {
  id: string;
  label: string;
  /** `on`: it is on the picture, and a tap takes it off. `off`: it cannot be shown now, and `note` is why. */
  look: "go" | "on" | "off";
  note: string | null;
  /** Asked for as it is tapped: a line has a new id each time. */
  command: () => OverlayCommand;
}

/** All of them always, in the same order: a thumb finds them without looking. */
export function keysOf(doc: Doc, now: number, live: LiveMatchState | null, match: Match): { title: string; keys: RemoteKey[] }[] {
  const { hold, card, sponsors } = sceneOf({}, doc?.scene);
  const line = strapOnAir(doc, now)?.type;
  const key = (id: string, label: string, on: boolean, why: string | null, show: () => OverlayCommand, hide: OverlayCommand): RemoteKey =>
    on ? { id, label, look: "on", note: "Tap to take it off", command: () => hide } : { id, label, look: why ? "off" : "go", note: why, command: show };
  /** Without a live score the picture is empty. */
  const unless = (can: (state: LiveMatchState) => boolean, why: string) => (!live ? "The match has not started" : can(live) ? null : why);
  return [
    {
      title: "For a few seconds",
      keys: LINES.map(({ type, label, why }) => key(type, label, line === type, unless((state) => strapAvailable(type, state), why), () => ({ type: "SHOW_STRAP", strap: { id: `${type}-${Date.now()}`, type, title: "", durationMs: LINE_MS } }), { type: "HIDE_STRAP" })),
    },
    {
      title: "Until you take it off",
      keys: WHOLE.map(({ id, label, why }) => key(id, label, card === id, unless((state) => presentationCardAvailable(id, state, match), why), () => ({ type: "SHOW_CARD", card: id }), { type: "HIDE_CARD" })),
    },
    {
      title: "More",
      keys: [
        { id: "next-sponsor", label: "Next sponsor", look: sponsors.length > 1 ? "go" : "off", note: sponsors.length > 1 ? null : sponsors.length ? "There is only one" : "No logos on the stream", command: () => ({ type: "NEXT_SPONSOR" }) },
        { id: "hold-score", label: "Hold the score", look: hold ? "on" : "go", note: hold ? "Tap to let it go on" : "While a mistake is put right", command: () => (hold ? letGo : { type: "SET_HOLD", hold: "card" }) },
        { id: "clear-graphics", label: "Clear the graphics", look: "go", note: "The score bar stays", command: () => ({ type: "PANIC_CLEAR" }) },
      ],
    },
  ];
}
