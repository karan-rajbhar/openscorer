/**
 * What a producer chooses for a stream before the match, in the words of the
 * app and the site: the look, its two colours, and what comes by itself.
 * What goes up by hand is in `desk.ts`. No web parts here.
 */

import { AUTO_RULE_IDS, AUTO_RULE_LABELS, type AutoRuleId } from "~/components/overlay/auto-graphics";
import { contrastRatio, parseHex, readableTextOn, shade, type OwnColours } from "~/components/overlay/overlay-themes";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { automaticRules, autoRulesIn, isAutomatic, isReplayRule, manualAutoRules, type AutoRule, type OverlayStateDoc } from "~/lib/overlay-state";

/**
 * A look as the app shows it to choose from: its bar and one card
 * (`node scripts/overlay-shots.mjs --looks` makes the files). Phones keep a
 * picture by its address: when they are made anew, `v` goes up.
 */
export const lookPicture = (look: string): string => `/overlay/looks/${look}.webp?v=1`;

export interface ColourPair {
  id: string;
  name: string;
  colours: OwnColours;
}

export const THE_LOOKS = "The look's own";
export const OWN_TWO = "Your own two";
/** What the first and the second one do. */
export const COLOURS_SAY = "The first is the ground of the bar and the cards. The second is for what stands out on it.";
export const ALIKE = "These two are hard to tell apart on a small screen.";

const pair = (id: string, name: string, primary: string, accent: string): ColourPair => ({ id, name, colours: { primary, accent } });

export const COLOUR_PAIRS: readonly ColourPair[] = [
  pair("blue-gold", "Blue and gold", "#0f4c81", "#ffb020"),
  pair("green-yellow", "Green and yellow", "#0b5d3b", "#ffd23f"),
  pair("maroon-sky", "Maroon and sky blue", "#6b1230", "#8fd3ff"),
  pair("red-white", "Red and white", "#b3121d", "#ffffff"),
  pair("purple-orange", "Purple and orange", "#3d1a78", "#ff9a3c"),
  pair("black-mint", "Black and mint", "#101010", "#19e0b4"),
  pair("yellow-black", "Yellow and black", "#f7d117", "#1d1d1b"),
  pair("white-red", "White and red", "#ffffff", "#d4142a"),
];

/** Under this the second one is lost on the first, however large it is written. */
const READS = 3;
export const alike = ({ primary, accent }: OwnColours): boolean => contrastRatio(primary, accent) < READS;

/** A colour's code as people type it ("0F4C81", "#fc0"); null: it is none, or not all of it. */
export const colourOf = (typed: string | null | undefined): string | null =>
  parseHex(typed) ? shade(typed!.trim(), 0) : null;

interface TeamOf {
  id: string;
  name: string;
  primary_color?: string | null;
  secondary_color?: string | null;
}

/** The two colours of each team that has one, as its page has them. */
export const teamPairs = (teams: readonly (TeamOf | null | undefined)[]): ColourPair[] =>
  teams.flatMap((team) => {
    const [primary, second] = [colourOf(team?.primary_color), colourOf(team?.secondary_color)].filter((c) => c !== null);
    if (!team || !primary) return [];
    const reads = second && !alike({ primary, accent: second });
    return [{ id: team.id, name: team.name, colours: { primary, accent: reads ? second : readableTextOn(primary) } }];
  });

export const sameColours = (a: OwnColours | null, b: OwnColours | null): boolean =>
  a === b || (!!a && !!b && colourOf(a.primary) === colourOf(b.primary) && colourOf(a.accent) === colourOf(b.accent));

/** What the colours in use are called. */
export const coloursName = (now: OwnColours | null, pairs: readonly ColourPair[]): string =>
  now ? (pairs.find((p) => sameColours(p.colours, now))?.name ?? OWN_TWO) : THE_LOOKS;

/** What it does that graphics come by themselves. */
export const BY_ITSELF = "The stream shows these as the match goes on. Nobody has to press a key.";

/** Which of them do. Replays are not counted: those want OBS to be set up. */
export function byThemselves(doc: OverlayStateDoc | null): "all" | "some" | "none" {
  if (isAutomatic(doc)) return "all";
  const rules = autoRulesIn(doc);
  return AUTO_RULE_IDS.some((id) => !isReplayRule(id) && rules[id]?.on) ? "some" : "none";
}
export const THEY_COME: Record<ReturnType<typeof byThemselves>, string> = {
  all: "Fours, wickets, scorecards and more, as they happen",
  some: "Only some of them are on",
  none: "Only the score, until somebody shows one",
};

export const switchThem = (doc: OverlayStateDoc | null, on: boolean): OverlayCommand => ({
  type: "SET_AUTO",
  auto: on ? automaticRules(autoRulesIn(doc)) : manualAutoRules(autoRulesIn(doc)),
});

/** One rule on or off, or for so long; the others as they are, as they are stored whole. */
export const changeRule = (doc: OverlayStateDoc | null, id: AutoRuleId, to: Partial<AutoRule>): OverlayCommand => {
  const rules = autoRulesIn(doc);
  return { type: "SET_AUTO", auto: { ...rules, [id]: { ...rules[id]!, ...to } } };
};

export const REPLAYS_NEED = "Only for OBS on a laptop, once replays are set up there.";

/** A rule's name, and what it shows. */
export function ruleWords(id: AutoRuleId): { title: string; note: string | null } {
  const [title, note] = AUTO_RULE_LABELS[id].split(": ") as [string, string?];
  return { title, note: note ? note[0]!.toUpperCase() + note.slice(1) : null };
}
