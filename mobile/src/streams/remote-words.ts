import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { byThemselves } from "~/lib/overlay/choices";
import { deskOf, onAir, type DeskKey, type DeskKind, type DeskNow } from "~/lib/overlay/desk";
import { sceneOf, type OverlayStateDoc } from "~/lib/overlay-state";

/**
 * The remote for a stream's graphics in words: what is on the picture now, and
 * what each key shows. What there is to show is one list for the app and the
 * site (`~/lib/overlay/desk`). No phone code: tested in `src/lib/app-streams`.
 */

export const HELD = "The stream holds the score";
export const LET_GO = "Let it go on";
export const letGo: OverlayCommand = { type: "SET_HOLD", hold: null };

const HOLD_LOOKS = { card: 'It says "Score being updated"', clean: "It shows no graphics at all", black: "The whole picture is black" };
const STAYS = "Stays until you take it off";
const TAKE_OFF = "Take it off";

export interface On {
  title: string;
  note: string;
  /** When it goes by itself, by the server's clock; null: it stays. */
  ends: number | null;
  /** The key that ends it, and what that sends. */
  off: string;
  command: OverlayCommand;
}

/** All that is on the picture beside the score, what matters most first. What comes by itself is not known here: only the stream's own page puts it up. */
export function onPicture(at: DeskNow): On[] {
  const { hold, showBug } = sceneOf({}, at.doc?.scene);
  const on: On[] = onAir(at).map(({ name, words, why, ends, hide }) => ({
    title: name, note: words ? `"${words}"` : (at.live && why) || (ends === null ? STAYS : "Goes by itself"), ends, off: TAKE_OFF, command: hide,
  }));
  if (hold) on.unshift({ title: HELD, note: HOLD_LOOKS[hold], ends: null, off: LET_GO, command: letGo });
  if (!showBug) on.push({ title: "The score is hidden", note: "Somebody hid it", ends: null, off: "Show the score", command: { type: "TOGGLE_BUG", visible: true } });
  return on;
}

const BESIDES = { all: "Cards come by themselves at the right moment", some: "Some graphics come by themselves", none: "Nothing else comes by itself" };

/** What the picture shows now, for the top of the page. */
export function inWords(on: On[], doc: OverlayStateDoc | null): { title: string; note: string } {
  const [first, ...others] = on;
  if (!first) return { title: "The score", note: BESIDES[byThemselves(doc)] };
  return { title: first.title, note: others.length ? `${first.note}. Also: ${others.map((o) => o.title).join(", ")}` : first.note };
}

/** Until when, for the eye: it is not read out each second. */
export const secondsLeft = (ends: number | null, now: number): string | null => (ends === null || ends <= now ? null : `${Math.ceil((ends - now) / 1000)} s`);

export interface RemoteKey {
  id: string;
  label: string;
  /** Where the heading over it is not beside it. */
  name: string;
  /** Where on the picture it goes, which is drawn on the key; null: it is no graphic. */
  kind: DeskKind | null;
  /** `on`: it is on the picture, and a tap takes it off. `off`: it cannot be shown now, and `note` is why. */
  look: "go" | "on" | "off";
  /** Whom it is about, or why it is grey; null: its label says it all. */
  note: string | null;
  /** Asked for as it is tapped: a line has a new id each time. `stay`: what is shown is left there until it is taken off. */
  command: (stay: boolean) => OverlayCommand;
  /** Held under the finger it is left there, one that is up already too; null: a big moment plays once, a break stays anyway. */
  hold: (() => OverlayCommand) | null;
}

const keyOf = ({ id, label, name, who, kind, stays, why, hide, show }: DeskKey): RemoteKey => ({
  id, label, name, kind,
  ...(hide ? { look: "on", note: "Tap to take it off", command: () => hide } : { look: why ? "off" : "go", note: why ?? who, command: (stay) => show(stay ? null : undefined) }),
  hold: why || stays || kind === "moment" ? null : () => show(null),
});

export interface RemoteGroup {
  id: string;
  title: string;
  /** What is in it, so that nobody has to look. */
  note: string;
  /** Something of it is on the picture. */
  on: boolean;
  /** What becomes of what is tapped there. */
  says: string;
  parts: { title: string | null; keys: RemoteKey[] }[];
}

const IN_IT: Record<string, string> = {
  players: "Who bats and who bowls, career, this tournament",
  scorecards: "Batting, bowling, fall of wickets, partnership",
  charts: "Runs per over, worm, run rates, wagon wheel",
  match: "Toss, teams, runs needed, result",
  tournament: "Points table, most runs, next match",
  breaks: "Drinks, rain, time out, innings break",
  moments: "Four, six, wicket, fifty, free hit",
  sponsors: "All of them on one card",
};
const GOES = "Each goes by itself. Hold a key to leave it there";
const STAY = "Each stays until you take it off";
const SAYS: Record<string, string> = { breaks: "A break stays until you take it off", moments: "Each plays once, over anything else" };

/** All of them always, in the same order: a thumb finds them without looking. */
export const groupsOf = (at: DeskNow, stay = false): RemoteGroup[] =>
  deskOf(at).map(({ id, title, parts }) => {
    const keys = parts.map((part) => ({ title: part.title, keys: part.keys.map(keyOf) }));
    return { id, title, note: IN_IT[id] ?? "", on: keys.some((part) => part.keys.some((k) => k.look === "on")), says: SAYS[id] ?? (stay ? STAY : GOES), parts: keys };
  });

const MOST_USED = ["batsman", "bowler", "scorecard", "target", "drinks", "our_sponsors"];

/** The handful that a hand is on most, large and always in sight. */
export function handful(groups: RemoteGroup[]): RemoteKey[] {
  const all = groups.flatMap((g) => g.parts.flatMap((p) => p.keys));
  return MOST_USED.map((id) => all.find((k) => k.id === id)!);
}

/** What is no graphic: with the sponsors, and under all the others. */
export function others({ doc }: DeskNow): Record<"next" | "hold" | "clear", RemoteKey> {
  const { hold, sponsors } = sceneOf({}, doc?.scene);
  const key = (id: string, label: string, look: RemoteKey["look"], note: string, command: OverlayCommand): RemoteKey => ({ id, label, name: label, kind: null, look, note, command: () => command, hold: null });
  return {
    next: key("next-sponsor", "Next sponsor", sponsors.length > 1 ? "go" : "off", sponsors.length > 1 ? "In the corner" : sponsors.length ? "There is only one" : "No logos on the stream", { type: "NEXT_SPONSOR" }),
    hold: key("hold-score", "Hold the score", hold ? "on" : "go", hold ? "Tap to let it go on" : "While a mistake is put right", hold ? letGo : { type: "SET_HOLD", hold: "card" }),
    clear: key("clear-graphics", "Clear the graphics", "go", "The score bar stays", { type: "PANIC_CLEAR" }),
  };
}
