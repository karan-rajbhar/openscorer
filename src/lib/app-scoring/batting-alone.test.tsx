// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";

/**
 * The last batter bats on alone, on the app's scoring page: what each part of
 * it shows and does. What becomes of it: `score/screen/batting-alone.test.tsx`.
 */

// As in `player-picker.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");

const APP = "../../../mobile";
interface Of { children?: ReactNode; items?: { value: string; label: string }[]; label?: string; testID?: string; accessibilityLabel?: string; disabled?: boolean; onPress?: () => void }
interface PickerRow { id: string; name: string; disabledReason?: string | null }
const own: Record<string, unknown> = {
  joining: () => undefined,
  PlayerPicker: ({ rows, onPick }: { rows: PickerRow[]; onPick: (id: string, name: string) => void }) =>
    rows.map((r) => <button key={r.id} type="button" data-testid={`pick-${r.id}`} disabled={Boolean(r.disabledReason)} onClick={() => onPick(r.id, r.name)}>{r.name} {r.disabledReason}</button>),
  Segmented: ({ label, items }: Of) => <p>{label}: {items!.map((i) => i.label).join(", ")}</p>,
  Press: ({ children, testID, accessibilityLabel, disabled, onPress }: Of) => <button type="button" data-testid={testID} aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>{children}</button>,
  StrikeMark: ({ children }: Of) => children, SunlightColors: ({ children }: Of) => children,
};
const page = new Proxy(own, { get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name], has: (_of, name) => name !== "then" });
for (const file of [
  ...["react-native", "react-native-reanimated", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "ball", "bat", "button", "card", "chip", "go", "list", "press", "sheet", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics", "@/bridge/toast", "@/feel/use-moments", `${APP}/src/scoring/player-picker`, `${APP}/src/scoring/board-motion`, `${APP}/src/scoring/ask`, `${APP}/src/scoring/break-sheet`,
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

type Part = ComponentType<{ s: object }>;
const { BattersSheet } = (await import(`${APP}/src/scoring/pick-sheets` as string)) as { BattersSheet: Part };
const { WicketSheet } = (await import(`${APP}/src/scoring/ball-sheets` as string)) as { WicketSheet: Part };
const { Banners } = (await import(`${APP}/src/scoring/banners` as string)) as { Banners: Part };
const { Crease } = (await import(`${APP}/src/scoring/board` as string)) as { Crease: Part };
const { Keypad } = (await import(`${APP}/src/scoring/keypad` as string)) as { Keypad: ComponentType<Record<string, unknown>> };

/** The page itself, around the real rows of who bats. */
let screen: object;
for (const file of [
  ...["expo-navigation-bar", "expo-router", "expo-status-bar", "react-native-safe-area-context"].map((name) => `${APP}/node_modules/${name}`),
  ...["after-match", "ball-sheets", "banners", "break-sheet", "fix-sheets", "keypad", "other-scorer", "pick-sheets", "rain-sheet", "save-state", "scorers-sheet", "settings", "settings-sheet", "shot-question", "squad-sheet", "tool-sheets"].map((name) => `@/scoring/${name}`),
  "@/live/use-lock-screen", "@/matches/match-sheet-store", "@/shortcuts/scoring-now", "@/streams/held", "@/ui/states",
]) vi.doMock(file, () => page);
vi.doMock("@/scoring/board", () => ({ Board: () => null, Crease }));
vi.doMock("~/app/matches/[id]/score/screen/use-scoring-screen", () => ({ useScoringScreen: () => screen }));
const { default: ScorePage } = (await import(`${APP}/src/app/matches/[id]/score` as string)) as { default: ComponentType };

const NAMES: Record<string, string> = { a1: "Asha Rao", a2: "Meera Iyer", a3: "Dev Patel" };
const squad = (ids: string[]) => ids.map((id) => ({ user_id: id, user: { full_name: NAMES[id] } }));
/** a1 is out off the second ball, and a2 is in. */
const did = () => ({
  handleBatsAlone: vi.fn(async () => ({ error: null })), handleConfirmBatsmen: vi.fn(async () => ({ error: null })), handleEndInnings: vi.fn(async () => undefined),
  handleUndo: vi.fn(), setShowSelectBatsmen: vi.fn(), setBatsmenFocus: vi.fn(), setRetireTarget: vi.fn(), setShowSelectBowler: vi.fn(),
});
const screenOf = (rule: boolean, ids: string[], more: object = {}) => ({
  ...did(),
  match: { status: "live", balls_per_over: 6, current_innings: 1, last_man_stands: rule }, isScorer: true, isProcessing: false,
  showSelectBatsmen: true, batsmenFocus: null, batsAlone: false, battersIn: false, strikerId: null, nonStrikerId: "a2", currentBowlerId: "b1",
  battingTeamPlayers: squad(ids), battingTeam: { name: "Lions" }, bowlingTeamPlayers: [], dismissedPlayerIds: new Set(["a1"]), lastBalls: ["1", "W"], rawDeliveries: [],
  currentInnings: { innings_number: 1, total_balls: 2, total_wickets: 1, batting_performances: [{ user_id: "a1", is_out: true, balls_faced: 2 }, { user_id: "a2", balls_faced: 0 }], partnerships: [{ batsman1_id: "a1", batsman2_id: "a2" }] },
  ...more,
});
const alone = { batsAlone: true, battersIn: true, strikerId: "a2", nonStrikerId: null, strikerDisplay: { id: "a2", name: "Meera Iyer", runs: 1, balls: 2, fours: 0, sixes: 0 } };
const KEY = "Meera Iyer bats on alone";
const END = "Nobody is left: end the innings";
/** The keys of the open sheet with their looks, in order, without the players and the way out. */
const keys = () => [...document.querySelectorAll<HTMLElement>("[data-testid='sheet'] button[data-look]")].filter((b) => b.textContent !== "Undo").map((b) => `${b.textContent} (${b.dataset.look})`);
const text = () => document.body.textContent;
const byId = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid='${id}']`)!;

afterEach(cleanup);

describe("Who comes in?", () => {
  it("has whoever is left bat on alone first where the match has it so, and somebody else never tapped in vain", () => {
    const s = screenOf(true, ["a1", "a2"]);
    render(<BattersSheet s={s} />);
    expect(text()).toContain("Who comes in?");
    expect(keys()).toEqual([`${KEY} (primary)`, `${END} (outline)`]);
    // Not out: not somebody to tap.
    expect(byId("pick-a2").disabled).toBe(true);
    fireEvent.click(byId("bats-alone"));
    expect(s.handleBatsAlone).toHaveBeenCalledWith("a2");
  });

  it("offers it to a side with nobody left where the match has it otherwise, and says that it goes for both", () => {
    render(<BattersSheet s={screenOf(false, ["a1", "a2"])} />);
    expect(keys()).toEqual([`${END} (outline)`, `${KEY} (outline)`]);
    expect(text()).toContain("goes for both sides");
  });

  it("has the squad, and the field to add somebody, before the way to end the innings unless the match has it so", () => {
    // Who adds each batter as they walk in has nobody left at every wicket.
    const endsLast = (rule: boolean) => {
      cleanup();
      render(<BattersSheet s={screenOf(rule, ["a1", "a2"])} />);
      const end = [...document.querySelectorAll("button")].find((b) => b.textContent === END)!;
      return Boolean(byId("pick-a2").compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    expect(endsLast(false)).toBe(true);
    expect(endsLast(true)).toBe(false);
  });

  it("does not push it while others can come in, nor in a match that is played otherwise or a super over", () => {
    const show = (s: object) => { cleanup(); render(<BattersSheet s={s} />); return keys(); };
    expect(show(screenOf(true, ["a1", "a2", "a3"]))).toEqual([`${KEY} (outline)`, `${END} (outline)`]);
    expect(show(screenOf(false, ["a1", "a2", "a3"]))).toEqual([`${END} (outline)`]);
    const superOver = screenOf(true, ["a1", "a2"]);
    superOver.match.current_innings = 3;
    expect(show(superOver)).toEqual([`${END} (outline)`]);
  });

  it("brings in somebody who came late", () => {
    const s = screenOf(true, ["a1", "a2", "a3"], { ...alone, batsmenFocus: "nonStriker" });
    render(<BattersSheet s={s} />);
    expect(text()).toContain("Who comes in?");
    expect(text()).toContain("Meera Iyer bats alone until somebody does");
    // They are in already, and no wicket has just fallen.
    expect(keys()).toEqual([]);
    expect(text()).not.toContain("Undo");
    fireEvent.click(byId("pick-a3"));
    expect(s.handleConfirmBatsmen).toHaveBeenCalledWith("a2", "a3");
  });

  it("changes whoever bats alone: no ends to swap, somebody else in their place", () => {
    const s = screenOf(true, ["a1", "a2", "a3"], { ...alone, batsmenFocus: "striker" });
    render(<BattersSheet s={s} />);
    expect(text()).toContain("Change Meera Iyer");
    expect(keys()).toEqual(["Wrong batter: it was someone else (soft)", "Meera Iyer retires (soft)"]);
    cleanup();
    const fresh = { ...s, currentInnings: { ...s.currentInnings, partnerships: [], batting_performances: [] } };
    render(<BattersSheet s={fresh} />);
    fireEvent.click(byId("pick-a3"));
    expect(s.handleBatsAlone).toHaveBeenCalledWith("a3");
  });

  it("starts again with one or two, or with none, once whoever batted alone went off hurt", () => {
    const s = screenOf(true, ["a1", "a2", "a3"], { nonStrikerId: null });
    render(<BattersSheet s={s} />);
    expect(text()).toContain("Who faces the next ball?");
    expect(keys()).toEqual([`${END} (outline)`]);
    fireEvent.click(byId("pick-a3"));
    expect(text()).toContain("Who is at the other end?");
    fireEvent.click(byId("bats-alone"));
    expect(s.handleBatsAlone).toHaveBeenCalledWith("a3");
  });
});

describe("while somebody bats alone", () => {
  it("the other row says so, and a tap on it asks who comes in", () => {
    const s = screenOf(true, ["a1", "a2"], alone);
    render(<Crease s={s} />);
    expect(byId("non-striker").textContent).toBe("Bats on alone");
    expect(byId("non-striker").getAttribute("aria-label")).toBe("Meera Iyer bats on alone. Bring somebody in");
    fireEvent.click(byId("non-striker"));
    expect(s.setBatsmenFocus).toHaveBeenCalledWith("nonStriker");
    expect(s.setShowSelectBatsmen).toHaveBeenCalledWith(true);
  });

  it("nobody is awaited, and nobody is asked who is out", () => {
    render(<Banners s={screenOf(true, ["a1", "a2"], alone)} />);
    expect(text()).toBe("");
    const s = { ...screenOf(true, ["a1", "a2"], alone), showWicketDialog: true, dismissalType: "run_out", fielderId: "", runsCompletedBeforeRunOut: 0 };
    render(<WicketSheet s={s} />);
    expect(text()).toContain("Who ran them out?");
    expect(text()).not.toContain("Who is out");
    cleanup();
    render(<WicketSheet s={{ ...s, nonStrikerId: "a1" }} />);
    expect(text()).toContain("Who is out: Meera Iyer, Asha Rao");
  });

  it("nobody is asked to come in once they are out, though others never batted", () => {
    const show = (more: object) => { cleanup(); screen = screenOf(true, ["a1", "a2", "a3"], { nonStrikerId: null, ...more }); render(<ScorePage />); return byId("striker")?.textContent; };
    expect(show({})).toBe("Choose the striker");
    expect(show({ isInningsComplete: true, nobodyComesIn: true })).toBeUndefined();
  });

  it("there are no ends to swap", () => {
    const onSwapEnds = vi.fn();
    const keypad = { onScore: vi.fn(), onWicket: vi.fn(), onUndo: vi.fn(), disabled: false, undoDisabled: false, freeHitsOn: false, waiting: null };
    const { rerender } = render(<Keypad {...keypad} />);
    expect(byId("swap-ends").disabled).toBe(true);
    rerender(<Keypad {...keypad} onSwapEnds={onSwapEnds} />);
    fireEvent.click(byId("swap-ends"));
    expect(onSwapEnds).toHaveBeenCalled();
  });
});
