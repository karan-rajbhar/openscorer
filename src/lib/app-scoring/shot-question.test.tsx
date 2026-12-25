// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { heldBall, holdBack, HOLD_MS, letGo } from "~/lib/held-ball";
import { enqueueAction, getPendingActions, getSendableActions, removeAction } from "~/lib/offline-queue";
import { ownQueue } from "~/lib/queue-owner";

/**
 * "Where did it go?" on the app's scoring page, over the hold and the queue
 * themselves: what each way out of it does with the ball, and with who bowls
 * next. What becomes of the ball on its way: `held-ball.test.ts`.
 */

// As in `player-picker.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");
const { usePreferencesStore } = await import("~/lib/stores/usePreferencesStore");

const APP = "../../../mobile";
interface Of { children?: ReactNode; testID?: string; title?: string; on?: boolean; chosen?: boolean; onToggle?: () => void; onPress?: () => void }
const own: Record<string, unknown> = {
  default: { View: ({ children }: Of) => <div data-testid="question">{children}</div> },
  FadeInDown: { duration: () => undefined },
  FadeOut: { duration: () => undefined },
  SwitchRow: ({ title, testID, on, onToggle }: Of) => <button type="button" role="switch" data-testid={testID} aria-checked={on} onClick={onToggle}>{title}</button>,
  Row: ({ title, testID, chosen, onPress }: Of) => <button type="button" data-testid={testID} aria-pressed={chosen} onClick={onPress}>{title}</button>,
  ActivityIndicator: () => null,
};
const page = new Proxy(own, {
  get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name],
  has: (_of, name) => name !== "then",
});
for (const file of [
  ...["react-native", "react-native-reanimated", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "list", "press", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics",
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

/** Who changed the score last, as every phone hears it. */
let lastChange: { uid: string; name: string; at: string } | null = null;
vi.doMock("~/lib/hooks/useLiveState", () => ({ useLiveState: () => ({ lastChange }) }));

const M = "M1";
const screenNow = {
  matchId: M, user: { id: "me" }, strikerId: "a1", nonStrikerId: "a2", strikerDisplay: { id: "a1", name: "Asha Rao" }, nonStrikerDisplay: { id: "a2", name: "Meera Iyer" },
  isOverComplete: false, setShowSelectBowler: vi.fn<(open: boolean) => void>(),
  match: { status: "live" }, isScorer: true, pendingCount: 1, deadLetterCount: 0, isSaving: false, isProcessing: false, isOffline: false, syncStuck: false, refusedHead: null,
};
type Screen = typeof screenNow;
const { ShotQuestion, useAskRows, useAsksWhere } = (await import(`${APP}/src/scoring/shot-question` as string)) as { ShotQuestion: ComponentType<{ s: Screen; covered: boolean }>; useAskRows: () => ReactNode; useAsksWhere: (s: Screen) => (runs: number) => boolean };
const { SaveState } = (await import(`${APP}/src/scoring/save-state` as string)) as { SaveState: ComponentType<{ s: Screen }> };

/** What the open page sent, whenever it was asked to: each ball by its place. */
let sent: (string | null)[][];
let close: () => void;
const placeOf = (a: ReturnType<typeof getPendingActions>[number]) => (a.type === "recordBall" ? (a.payload.event.shotZone ?? null) : a.type);
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sent = [];
  screenNow.setShowSelectBowler.mockClear();
  close = ownQueue(M, async () => void sent.push(getSendableActions(M).map(placeOf)));
});
afterEach(() => { cleanup(); letGo(M); close(); vi.useRealTimers(); });

/** So many runs by `batsmanId`, held back as the page does it. */
const hit = (id: string, runsScored = 4, batsmanId = "a1") => act(() => {
  const ball = enqueueAction(M, "recordBall", { matchId: M, bowlerId: "b1", batsmanId, nonStrikerId: "a2", event: { runsScored } as never }, id, { instant: true });
  if (ball.type === "recordBall") holdBack(ball);
});
const show = (of: Partial<Screen> = {}, covered = false) => {
  const { rerender, queryByTestId, getByTestId } = render(<ShotQuestion s={{ ...screenNow, ...of }} covered={covered} />);
  const text = () => queryByTestId("question")?.textContent ?? null;
  return { text, tap: (id: string) => fireEvent.click(getByTestId(id)), again: (more: Partial<Screen>, over = false) => rerender(<ShotQuestion s={{ ...screenNow, ...of, ...more }} covered={over} />), all: () => [...document.querySelectorAll("button")].map((b) => b.textContent) };
};

describe("the question where the shot went", () => {
  it("is there while a ball is held back, with the eight parts as they lie on the field", () => {
    const { text, all } = show();
    expect(text()).toBeNull();
    hit("one");
    expect(text()).toContain("Where did it go?");
    expect(text()).toContain("4 runs by Asha Rao");
    expect(all()).toEqual(["Skip", "Point", "Third man", "Fine leg", "Square leg", "Cover", "Long off", "Long on", "Mid-\u200bwicket"]);
  });

  it("names who hit it, though they have run and are at the other end now", () => {
    const { text } = show({ strikerId: "a2", nonStrikerId: "a1", strikerDisplay: { id: "a2", name: "Meera Iyer" }, nonStrikerDisplay: { id: "a1", name: "Asha Rao" } });
    hit("one", 1);
    expect(text()).toContain("1 run by Asha Rao");
  });

  it("goes with a tap on a part, and the ball goes with that", () => {
    const { text, tap } = show();
    hit("one");
    tap("shot-mid_wicket");
    expect(text()).toBeNull();
    expect(sent).toEqual([["mid_wicket"]]);
  });

  it("goes with Skip, and the ball as it is", () => {
    const { text, tap } = show();
    hit("one");
    tap("skip-shot");
    expect(text()).toBeNull();
    expect(sent).toEqual([[null]]);
  });

  it("goes by itself after some seconds, and stands for the next ball in its place", () => {
    const { text } = show();
    hit("one");
    hit("two", 6);
    expect(text()).toContain("6 runs by Asha Rao");
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(text()).toBeNull();
    expect(sent).toEqual([[null, null]]);
  });

  it("does not wait where nobody sees it", () => {
    const { text, again } = show();
    hit("one");
    again({}, true);
    expect([text(), heldBall(M), sent]).toEqual([null, null, [[null]]]);
  });

  describe("at the end of an over", () => {
    const over = { isOverComplete: true };

    it.each<[string, (on: ReturnType<typeof show>) => void]>([
      ["an answer", (on) => on.tap("shot-cover")],
      ["Skip", (on) => on.tap("skip-shot")],
      ["its ten seconds", () => act(() => void vi.advanceTimersByTime(HOLD_MS))],
    ])("asks who bowls next after %s, once", (_what, end) => {
      const on = show(over);
      hit("one");
      expect(screenNow.setShowSelectBowler).not.toHaveBeenCalled();
      end(on);
      on.again(over);
      expect(screenNow.setShowSelectBowler.mock.calls).toEqual([[true]]);
    });

    it("does not ask it after an Undo, nor over what is open already", () => {
      const { again } = show(over);
      hit("one");
      act(() => removeAction(M, "one"));
      again({ isOverComplete: false });
      hit("two");
      again(over, true);
      again(over);
      expect(screenNow.setShowSelectBowler).not.toHaveBeenCalled();
    });
  });
});

describe("the state of saving meanwhile", () => {
  const says = (of: Partial<Screen> = {}) => {
    const { getByTestId } = render(<SaveState s={{ ...screenNow, ...of }} />);
    act(() => void vi.advanceTimersByTime(5_000));
    return getByTestId("save-state").textContent;
  };

  it("does not worry anybody about a ball that waits for its place", () => {
    hit("one");
    expect(says()).toBe("Saved");
  });

  it("speaks up for one before it that did not get there", () => {
    hit("one");
    expect(says({ pendingCount: 2, syncStuck: true })).toBe("Not saved: try again");
  });

  it("counts it with those kept without a signal", () => {
    hit("one");
    expect(says({ isOffline: true })).toBe("Offline · 1 kept");
  });

  it("is as ever once it is let go", () => {
    hit("one");
    act(() => letGo(M));
    expect(says()).toBe("Saving");
  });
});

describe("the switch in Match tools", () => {
  const Rows = () => {
    const asks = useAsksWhere(screenNow);
    return <>{useAskRows()}<output>{[0, 1, 2, 4, 6].filter((runs) => asks(runs)).join()}</output></>;
  };

  it("is off at first, begins with fours and sixes, and may ask after every run", () => {
    act(() => usePreferencesStore.getState().resetPreferences());
    const { getByTestId, queryByTestId, container } = render(<Rows />);
    const after = () => container.querySelector("output")!.textContent;
    const tap = (id: string) => fireEvent.click(getByTestId(id));
    expect([after(), getByTestId("ask-where").getAttribute("aria-checked"), queryByTestId("ask-all")]).toEqual(["", "false", null]);
    tap("ask-where");
    expect([after(), getByTestId("ask-boundaries").getAttribute("aria-pressed")]).toEqual(["4,6", "true"]);
    tap("ask-all");
    expect([after(), getByTestId("ask-all").getAttribute("aria-pressed")]).toEqual(["1,2,4,6", "true"]);
    tap("ask-where");
    expect([after(), queryByTestId("ask-all")]).toEqual(["", null]);
  });

  it("is not asked just after somebody else scored: a ball of theirs meanwhile would have the one held back refused", () => {
    act(() => usePreferencesStore.getState().setWagonWheelMode("all"));
    const asked = (uid: string, secondsAgo: number) => {
      lastChange = { uid, name: "Nils", at: new Date(Date.now() - secondsAgo * 1000).toISOString() };
      const { container, unmount } = render(<Rows />);
      const runs = container.querySelector("output")!.textContent;
      unmount();
      return runs;
    };
    expect([asked("me", 1), asked("other", 5), asked("other", 119), asked("other", 121)]).toEqual(["1,2,4,6", "", "", "1,2,4,6"]);
    lastChange = null;
  });
});
