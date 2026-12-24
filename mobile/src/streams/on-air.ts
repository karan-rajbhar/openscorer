/** What a stream shows beside the score, and what the page of it sends. No phone code: tested from `src/lib/app-streams`. */
import { AUTO_RULE_IDS } from "~/components/overlay/auto-graphics";
import { OVERLAY_THEMES, resolveOverlayTheme } from "~/components/overlay/overlay-themes";
import type { SponsorItem } from "~/components/overlay/types";
import type { CommandRecord, OverlayCommand } from "~/components/overlay/use-overlay-producer";
import type { Sponsor } from "~/lib/firebase/types";
import { NOTICES } from "~/lib/overlay/desk";
import { overlaySponsorItems } from "~/lib/overlay/sponsor-items";
import { applyOverlayPatch, automaticRules, autoRulesIn, isAutomatic, isReplayRule, manualAutoRules, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";
import { ON_A_STREAM } from "./sponsors";

type Doc = OverlayStateDoc | null;

/**
 * As it is once the latest tap is through: a tap shows at once, not when its
 * answer is there. `seen`: the version that was there as it was tapped. Once
 * the tap is stored a later one has it, and what somebody else did after it.
 * `at`: the time of the tap, by the server's clock, where that matters.
 */
export function asSent(doc: Doc, last: Pick<CommandRecord, "status" | "command"> | null, seen = 0, at = 0): Doc {
  const under = last?.status === "sending" || (last?.status === "sent" && (doc?.version ?? 0) <= seen);
  if (!last || !under) return doc;
  const patch = overlayPatchOf(last.command, at);
  return patch ? applyOverlayPatch(doc, patch, null, at) : doc;
}

export const lookOf = (doc: Doc): string => resolveOverlayTheme(doc?.scene.theme);

/** "Custom" wants two colours, which only the website asks for: it is here where it is in use. */
export const looksFor = (now: string) => OVERLAY_THEMES.filter((look) => look.id !== "custom" || now === "custom");

/** The cards after a four or a wicket and the like. Replays are not among them: those want OBS to be set up. */
export function byThemselves(doc: Doc): "all" | "some" | "none" {
  if (isAutomatic(doc)) return "all";
  const rules = autoRulesIn(doc);
  return AUTO_RULE_IDS.some((id) => !isReplayRule(id) && rules[id]?.on) ? "some" : "none";
}

export const switchThem = (doc: Doc, on: boolean): OverlayCommand =>
  ({ type: "SET_AUTO", auto: on ? automaticRules(autoRulesIn(doc)) : manualAutoRules(autoRulesIn(doc)) });

/** What lies over the picture until somebody takes it off. What goes by itself after some seconds is not counted. */
export const noticeOn = (doc: Doc) => (doc?.strap?.durationMs === -1 ? doc.strap : null);

/** Something that stays on the picture until somebody takes it off, whatever becomes of the match. */
export const leftOn = (doc: Doc): boolean => noticeOn(doc) !== null || Boolean(doc?.scene.hold);

/** Of the control room's notices those a scorer needs at the ground. */
export const AT_THE_GROUND = NOTICES.filter((n) => n.type === "drinks" || n.type === "rain_delay");

/** One at a time. For drinks and rain the picture has its own words; `words` are for "custom". */
export const showNotice = (type: (typeof AT_THE_GROUND)[number]["type"] | "custom", words = ""): OverlayCommand =>
  ({ type: "SHOW_STRAP", strap: { id: `${type}-${Date.now()}`, type, title: words.trim(), durationMs: -1 } });

export const TEST_SAYS = "The score is on your stream";
/** Who streams from this phone has to open the other app first. */
export const TEST_SECONDS = 60;

export const testLine = (): OverlayCommand =>
  ({ type: "SHOW_STRAP", strap: { id: `test-${Date.now()}`, type: "custom", badge: "Test", title: TEST_SAYS, durationMs: TEST_SECONDS * 1000 } });

/**
 * `on`: the logos a match's stream has. It takes a copy of the club's or the
 * tournament's (`theirs`), so a later change to those is not there by itself.
 * `put`: what a tap sends; null when there is nothing to do.
 */
export function sponsorsRow(on: readonly SponsorItem[], theirs: Sponsor[]): { note: string; put: SponsorItem[] | null } | null {
  const put = overlaySponsorItems(theirs, "corner").slice(0, ON_A_STREAM);
  if (!on.length && !put.length) return null;
  const same = on.length === put.length && put.every((s, i) => s.id === on[i]!.id && s.name === on[i]!.name && s.logoUrl === on[i]!.logoUrl);
  if (same) return { note: on.length === 1 ? "1 logo in the corner" : `${on.length} logos take turns in the corner`, put: null };
  return { note: on.length ? "Not as they are now. Tap to bring them up to date." : "Not on the picture yet. Tap to put them there.", put };
}
