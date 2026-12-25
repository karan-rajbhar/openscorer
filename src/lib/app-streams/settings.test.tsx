// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import { AUTO_RULE_GROUPS, AUTO_RULE_IDS } from "~/components/overlay/auto-graphics";
import { DEFAULT_OVERLAY_THEME, OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import type { SendResult } from "~/components/overlay/send-command";
import type { ProducerCommand } from "~/components/overlay/types";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { ALIKE, COLOUR_PAIRS, lookPicture, OWN_TWO, THE_LOOKS, THEY_COME } from "~/lib/overlay/choices";
import type { MatchSponsors } from "~/lib/overlay/sponsors";
import { applyOverlayPatch, autoRulesIn, isReplayRule, overlayPatchOf, sceneOf, type OverlayStateDoc } from "~/lib/overlay-state";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx` of the auction: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { useSyncExternalStore } = await import("react");

const APP = "../../../mobile";
const toasts: string[] = [];
const led: string[] = [];
const given: string[] = [];
const say = (words: string) => void toasts.push(words);
interface SwitchOf { testID: string; title: string; note?: string; on: boolean; onToggle: () => void }
const more: Record<string, unknown> = {
  toast: { success: say, error: say }, go: (to: string) => void led.push(to), SITE_URL: "https://site",
  SwitchRow: ({ testID, title, note, on, onToggle }: SwitchOf) => <button type="button" data-testid={testID} aria-pressed={on} onClick={onToggle}>{title} {note}</button>,
  // Which one is chosen is all there is to see of a look, colours or a place.
  Row: ({ testID, title, note, chosen, lead, onPress }: { testID: string; title: string; note?: string; chosen?: boolean; lead?: ReactNode; onPress?: () => void }) => <button type="button" data-testid={testID} aria-pressed={chosen} onClick={onPress}>{lead}{title} {note}</button>,
  Press: ({ testID, accessibilityState, children, onPress }: { testID: string; accessibilityState?: { checked?: boolean }; children?: ReactNode; onPress?: () => void }) => <button type="button" data-testid={testID} aria-pressed={accessibilityState?.checked} onClick={onPress}>{children}</button>,
  // Of several lines, where it is asked for.
  Field: ({ testID, label, value, onChangeText }: { testID: string; label: string; value: string; onChangeText: (text: string) => void }) => <label>{label}<textarea data-testid={testID} value={value} readOnly onInput={(e) => onChangeText(e.currentTarget.value)} /></label>,
  Image: ({ source }: { source: { uri: string } }) => <img alt="" src={source.uri} />,
  Share: { share: async ({ message }: { message: string }) => void given.push(message) },
  storedPicture: (uri: string) => ({ uri }), useIsDark: () => false,
};
const plain = new Proxy(parts, { get: (of, name) => more[name as string] ?? (of as Record<string | symbol, unknown>)[name] });
for (const file of [
  ...["react-native", "expo-image", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["auction/server-clock", "bridge/env", "bridge/haptics", "bridge/toast", "ui/avatar", "ui/button", "ui/choices", "ui/field", "ui/go", "ui/list", "ui/press", "ui/states", "ui/swipe", "ui/tabs", "ui/text", "ui/theme"].map((name) => `@/${name}`),
  `${APP}/src/streams/streamers`,
]) vi.doMock(file, () => plain);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/react-native-svg`, () => ({ default: () => null, Path: () => null }));
/** The logos of its club or its tournament. */
let theirs: MatchSponsors | undefined;
vi.doMock("@/data/streams", () => ({ useMatchSponsors: () => ({ data: theirs }), useGroundLinks: () => ({ data: null }) }));

/** What the stream shows, as the server has it, and what left the phone: each is answered by hand, or all as they come. */
let doc: OverlayStateDoc | null;
let answers: "all" | "none" | "by hand";
let version = 0;
let watchers: (() => void)[] = [];
const watch = (changed: () => void) => { watchers.push(changed); return () => { watchers = watchers.filter((w) => w !== changed); }; };
const store = (command: OverlayCommand) => {
  doc = applyOverlayPatch(doc, overlayPatchOf(command, Date.now())!, "x", Date.now());
  version += 1;
  watchers.forEach((changed) => changed());
};
const out: { command: ProducerCommand; answer: (result: SendResult) => Promise<void> }[] = [];
vi.doMock("~/components/overlay/use-overlay-state", () => ({
  useOverlayStateDoc: () => { useSyncExternalStore(watch, () => version); return { doc, loaded: true, status: "connected" }; },
}));
vi.doMock("~/components/overlay/send-command", () => ({
  sendOverlayCommand: (_match: string, command: ProducerCommand) => new Promise<SendResult>((done) => {
    const answer = (result: SendResult) => { if (result.ok) store(command); done(result); };
    out.push({ command, answer: (result) => act(async () => answer(result)) });
    if (answers === "all") answer({ ok: true });
    if (answers === "none") done({ ok: false, message: "No connection. Check the internet, then try again." });
  }),
}));
vi.doMock("~/app/overlay/sponsor-actions", () => ({ getMatchSponsors: () => Promise.resolve({ sponsors: [] }) }));

// Not for the type checker: what the page is made of is the app's, and has its own types there.
type Part = ComponentType<Record<string, unknown>>;
const load = async (file: string) => (await import(`../../../mobile/src/streams/${file}` as string)) as Record<string, Part>;
const { StreamSettings } = await load("settings") as { StreamSettings: Part };
const { Looks, Colours } = await load("look") as Record<"Looks" | "Colours", Part>;
const { ByItself } = await load("by-itself") as { ByItself: Part };
const { MatchSponsorsSheet } = await load("match-sponsors") as { MatchSponsorsSheet: Part };
const { MoreOf } = await load("more") as { MoreOf: Part };
const { useDesk } = (await import("../../../mobile/src/streams/use-desk" as string)) as { useDesk: (matchId: string) => unknown };

const LIONS = { ...DEMO_MATCH_DETAILS.team1, name: "Riverside Lions", primary_color: "#7f1d1d", secondary_color: "#facc15" };
const MATCH = { ...DEMO_MATCH_DETAILS, id: "m1", club_id: "c1", tournament_id: null, team1: LIONS };
const opened: string[] = [];
function open(Of: Part, props: Record<string, unknown> = {}) {
  const Page = () => <Of match={MATCH} link="https://site/overlay/m1" scores onOpen={(what: string) => opened.push(what)} {...props} desk={useDesk("m1")} />;
  const page = render(<Page />);
  const key = (id: string) => page.getByTestId(id);
  return {
    key,
    has: (id: string) => page.queryByTestId(id) !== null,
    text: () => page.container.textContent!,
    chosen: (id: string) => key(id).getAttribute("aria-pressed") === "true",
    tap: (id: string) => act(async () => { fireEvent.click(key(id)); }),
    type: (id: string, text: string) => act(async () => { fireEvent.input(key(id), { target: { value: text } }); }),
    pictures: () => [...page.container.querySelectorAll("img")].map((i) => i.getAttribute("src")),
  };
}
const last = () => out.at(-1)!.command;
const scene = () => sceneOf({}, doc?.scene);

beforeEach(() => {
  doc = null;
  answers = "all";
  theirs = { source: null, sourceId: null, sponsors: [] };
  watchers = [];
  for (const list of [toasts, opened, led, given, out]) list.length = 0;
});
afterEach(cleanup);

describe("how a match's stream looks, on the phone", () => {
  it("opens before anything was ever sent, in the order in which it is done", () => {
    const page = open(StreamSettings);
    const order = ["How it looks", "Sponsors", "Does it work?", "During the match", "The ground's link", "More"].map((title) => page.text().indexOf(title));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThanOrEqual(0);
    expect(page.text()).toContain("so that you know before the first ball");
  });

  it("says what it has now: the look with its picture, the colours, the sponsors, what comes by itself", async () => {
    const page = open(StreamSettings);
    const look = OVERLAY_THEMES.find((t) => t.id === DEFAULT_OVERLAY_THEME)!;
    expect(page.key("stream-look").textContent).toContain(look.label);
    expect(page.pictures()).toEqual([`https://site${lookPicture(look.id)}`]);
    expect(page.key("stream-colours").textContent).toContain(THE_LOOKS);
    expect(page.key("stream-alone").textContent).toContain(THEY_COME.all);
    await act(async () => store({ type: "SET_COLOURS", colours: COLOUR_PAIRS[2]!.colours }));
    expect(page.key("stream-colours").textContent).toContain(COLOUR_PAIRS[2]!.name);
    await act(async () => store({ type: "SET_COLOURS", colours: { primary: "#7f1d1d", accent: "#facc15" } }));
    expect(page.key("stream-colours").textContent).toContain("Riverside Lions");
    for (const what of ["look", "colours", "sponsors", "alone", "people", "ground", "more"]) await page.tap(`stream-${what}`);
    expect(opened).toEqual(["look", "colours", "sponsors", "alone", "people", "ground", "more"]);
  });

  it("moves the score bar with a tap on its drawing", async () => {
    const page = open(StreamSettings);
    expect(page.chosen("place-bottom")).toBe(true);
    answers = "by hand";
    await page.tap("place-top");
    expect(last()).toMatchObject({ type: "SET_LAYOUT", layout: "top" });
    expect(page.chosen("place-top")).toBe(true);
    // The one it has already: nothing to send.
    await page.tap("place-top");
    expect(out).toHaveLength(1);
  });

  it("leads to the remote, once", async () => {
    const page = open(StreamSettings);
    await page.tap("stream-graphics");
    expect(led).toEqual(["/matches/m1/graphics"]);
    cleanup();
    // While the match is on it stands at the top of the page.
    expect(open(StreamSettings, { live: true }).has("stream-graphics")).toBe(false);
  });

  it("lets only who scores the match say who else runs it", () => {
    expect(open(StreamSettings, { scores: false }).has("stream-people")).toBe(false);
  });
});

describe("a test", () => {
  it("asks whether it got there, and is taken off once it was seen", async () => {
    const page = open(StreamSettings);
    await page.tap("send-test");
    expect(doc?.strap).toMatchObject({ badge: "Test" });
    await page.tap("test-seen");
    expect(doc?.strap).toBeNull();
    expect(toasts).toEqual(["Your stream shows the score"]);
    expect(page.has("test-seen")).toBe(false);
  });

  it("waits for its turn, and says so", async () => {
    answers = "by hand";
    const page = open(StreamSettings);
    await page.tap("place-top");
    await page.tap("send-test");
    expect(page.key("send-test")).toHaveProperty("disabled", true);
    await out[0]!.answer({ ok: true });
    expect(last()).toMatchObject({ type: "SHOW_STRAP", strap: { badge: "Test" } });
    await out[1]!.answer({ ok: true });
    expect(page.has("test-seen")).toBe(true);
  });

  it("leaves what somebody else has put there since", async () => {
    const page = open(StreamSettings);
    await page.tap("send-test");
    await act(async () => store({ type: "SHOW_STRAP", strap: { id: "theirs", type: "drinks", title: "", durationMs: -1 } }));
    await page.tap("test-seen");
    expect(doc?.strap).toMatchObject({ id: "theirs" });
  });

  it("helps whoever does not see it, and says when it was not sent at all", async () => {
    const page = open(StreamSettings);
    await page.tap("send-test");
    await page.tap("test-not-seen");
    expect(opened).toEqual(["trouble"]);
    answers = "none";
    await page.tap("send-test");
    expect(page.text()).toContain("Not sent. No connection.");
    expect(page.has("test-seen")).toBe(false);
  });
});

describe("the looks", () => {
  it("are pictures, as many as there are, and a tap changes the stream", async () => {
    const page = open(Looks);
    expect(page.pictures()).toEqual(OVERLAY_THEMES.map((t) => `https://site${lookPicture(t.id)}`));
    expect(page.chosen(`look-${DEFAULT_OVERLAY_THEME}`)).toBe(true);
    const other = OVERLAY_THEMES.find((t) => t.id !== DEFAULT_OVERLAY_THEME)!;
    await page.tap(`look-${other.id}`);
    expect(scene().theme).toBe(other.id);
    expect(page.chosen(`look-${other.id}`)).toBe(true);
    expect(page.key(`look-${other.id}`).textContent).toContain(other.description);
  });

  it("go back when it did not get there, and say why", async () => {
    answers = "none";
    const page = open(Looks);
    await page.tap(`look-${OVERLAY_THEMES.find((t) => t.id !== DEFAULT_OVERLAY_THEME)!.id}`);
    expect(page.chosen(`look-${DEFAULT_OVERLAY_THEME}`)).toBe(true);
    expect(toasts).toEqual(["No connection. Check the internet, then try again."]);
  });

  it("are shown in their own colours, which is said when the stream has others", async () => {
    const page = open(Looks);
    expect(page.text()).not.toContain("in their own colours");
    await act(async () => store({ type: "SET_COLOURS", colours: COLOUR_PAIRS[0]!.colours }));
    expect(page.text()).toContain("Here in their own colours. Your stream keeps the two you chose.");
  });
});

describe("the colours", () => {
  it("are the look's own, a team's, or a ready pair", async () => {
    const page = open(Colours);
    expect(page.chosen("colours-own")).toBe(true);
    await page.tap(`colours-${LIONS.id}`);
    expect(scene().colours).toEqual({ primary: "#7f1d1d", accent: "#facc15" });
    for (const { id, colours } of COLOUR_PAIRS) {
      await page.tap(`colours-${id}`);
      expect(scene().colours).toEqual(colours);
    }
    await page.tap("colours-own");
    expect(scene().colours).toBeNull();
  });

  it("are two of one's own once both codes are whole", async () => {
    const page = open(Colours);
    await page.type("colour-primary", "12345");
    expect(page.key("use-colours")).toHaveProperty("disabled", true);
    await page.type("colour-primary", "123456");
    await page.type("colour-accent", "#1b3d5f");
    expect(page.text()).toContain(ALIKE);
    await page.type("colour-accent", "#FEDCBA");
    expect(page.text()).not.toContain(ALIKE);
    expect(out).toHaveLength(0);
    // Not sent, they are still there to be sent again.
    answers = "none";
    await page.tap("use-colours");
    expect(page.key("colour-accent")).toHaveProperty("value", "#FEDCBA");
    answers = "all";
    await page.tap("use-colours");
    expect(scene().colours).toEqual({ primary: "#123456", accent: "#fedcba" });
    expect(page.key("use-colours")).toHaveProperty("disabled", true);
    cleanup();
    expect(open(StreamSettings).key("stream-colours").textContent).toContain(OWN_TWO);
  });
});

describe("what comes by itself", () => {
  it("has one switch for all of it, and one for each", async () => {
    const page = open(ByItself);
    for (const { title, ids } of AUTO_RULE_GROUPS) {
      expect(page.text()).toContain(title);
      for (const id of ids) expect(page.chosen(`rule-${id}`)).toBe(!isReplayRule(id));
    }
    await page.tap("graphics-alone");
    expect(AUTO_RULE_IDS.filter((id) => autoRulesIn(doc)[id]!.on)).toEqual([]);
    expect(page.key("graphics-alone").textContent).toContain(THEY_COME.none);
    await page.tap("rule-sting_six");
    expect(AUTO_RULE_IDS.filter((id) => autoRulesIn(doc)[id]!.on)).toEqual(["sting_six"]);
    expect(page.key("graphics-alone").textContent).toContain(THEY_COME.some);
  });

  it("loses no switch when several are turned before the first got there", async () => {
    answers = "by hand";
    const page = open(ByItself);
    for (const id of ["sting_four", "sting_six", "new_bowler"]) {
      await page.tap(`rule-${id}`);
      expect(page.chosen(`rule-${id}`)).toBe(false);
    }
    expect(out).toHaveLength(1);
    await out[0]!.answer({ ok: true });
    await out[1]!.answer({ ok: true });
    expect(out).toHaveLength(2);
    expect(AUTO_RULE_IDS.filter((id) => !isReplayRule(id) && !autoRulesIn(doc)[id]!.on)).toEqual(["sting_four", "sting_six", "new_bowler"]);
  });
});

describe("the sponsors", () => {
  const logo = (id: string) => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots: ["corner" as const] });

  it("are put on the stream, or brought up to date", async () => {
    theirs = { source: "club", sourceId: "c1", sponsors: [logo("a"), logo("b")] };
    const page = open(MatchSponsorsSheet);
    expect(page.pictures()).toEqual(["https://s/a.webp", "https://s/b.webp"]);
    expect(page.text()).toContain("Not on the stream yet.");
    await page.tap("put-sponsors");
    expect(scene().sponsors.map((s) => s.id)).toEqual(["a", "b"]);
    expect(page.text()).toContain("2 sponsors: they take turns in the corner");
    expect(page.has("put-sponsors")).toBe(false);
    await page.tap("kept-sponsors");
    expect(led).toEqual(["/sponsors/club/c1"]);
  });

  it("can be names alone, where there is no logo", async () => {
    const page = open(MatchSponsorsSheet, { match: { ...MATCH, club_id: null } });
    expect(page.has("kept-sponsors")).toBe(false);
    await page.type("sponsor-names", "Bay Print\nCorner Dairy");
    await page.tap("put-names");
    expect(scene().sponsors.map((s) => s.name)).toEqual(["Bay Print", "Corner Dairy"]);
    expect(page.key("put-names")).toHaveProperty("disabled", true);
  });

  it("can have a line on the score bar", async () => {
    const page = open(MatchSponsorsSheet);
    await page.type("sponsor-line", "Presented by Bay Print");
    await page.tap("show-line");
    expect(scene().sponsor).toBe("Presented by Bay Print");
    await page.type("sponsor-line", "");
    await page.tap("show-line");
    expect(scene().sponsor).toBe("");
  });
});

describe("behind More", () => {
  it("is a link that waits for a late camera, and lines to set it up by: for everybody", async () => {
    const page = open(MoreOf, { may: false });
    expect(page.has("give-link")).toBe(false);
    await page.tap("choice-5");
    await page.tap("give-link");
    await page.tap("stream-edges");
    await page.tap("give-link");
    expect(given).toEqual(["https://site/overlay/m1?delay=5", "https://site/overlay/m1?delay=5&safe=true"]);
    // What changes the stream is not.
    expect(page.has("stream-sound")).toBe(false);
  });

  it("is the sound, and the score bar: shown or not, and higher up", async () => {
    const page = open(MoreOf, { may: true });
    await page.tap("stream-sound");
    await page.tap("score-bar");
    await page.tap("choice-64");
    expect(scene()).toMatchObject({ sound: true, showBug: false, marginOffsetPx: 64 });
    expect(page.text()).toContain("Replay Buffer");
    // At the top nothing lifts it.
    await act(async () => store({ type: "SET_LAYOUT", layout: "top" }));
    expect(page.has("choice-64")).toBe(false);
  });
});
