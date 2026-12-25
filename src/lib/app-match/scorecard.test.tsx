// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { BallEvent, Match } from "~/lib/match-types";
import { playedMatch } from "~/test/played-match";

/**
 * The scorecard of the app as one uses it: who is captain and keeper, and
 * what a tap on a bowler opens. What it says: `scorecard-rows.test.ts`.
 */

// As in `player-picker.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");

const APP = "../../../mobile";
interface Of { children?: ReactNode; accessibilityLabel?: string; accessibilityState?: { expanded?: boolean }; onPress?: () => void }
const went: string[] = [];
const own: Record<string, unknown> = {
  View: ({ children, accessibilityLabel }: Of) => <div aria-label={accessibilityLabel}>{children}</div>,
  Press: ({ children, accessibilityLabel, accessibilityState, onPress }: Of) => <div role="button" tabIndex={0} aria-label={accessibilityLabel} aria-expanded={accessibilityState?.expanded} onClick={onPress}>{children}</div>,
  T: ({ children }: Of) => <span>{children}</span>, Num: ({ children }: Of) => <span>{children} </span>,
  Bone: () => <i>waits</i>, useWhy: () => "Check your connection and try again.",
  go: (path: string) => went.push(path), useColors: () => ({}), alpha: () => "", TOUCH: 48,
};
const page = new Proxy(own, {
  get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name],
  has: (_of, name) => name !== "then",
});
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "bat", "card", "go", "num", "press", "states", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/ui/load-state", () => vi.importActual(`${APP}/src/ui/load-state`));
/** What the phone has of the ball log. */
let log: { data?: BallEvent[]; status: string; error?: unknown; errorUpdateCount: number };
vi.doMock("~/lib/hooks/useMatchQueries", () => ({ useMatchBallLogQuery: () => log }));
const { Scorecard } = (await import(`${APP}/src/matches/scorecard` as string)) as { Scorecard: ComponentType<{ match: Match; picked: string | null; onPick: () => void }> };

const names = [["Asha Rao", "Meera Iyer", "Tara Bose", "Nila Sen", "Uma Das"], ["Lee Brook", "Jo Hill", "Max Stone", "Sam Field", "Kit Moor"]] as const;
/** As the page gets it: the balls are in the log, not in the match. */
const whole = playedMatch({ players: 5, names, match: { overs_per_innings: 5 }, begin: Array.from({ length: 30 }, () => ({ runs_scored: 1 })) });
const match: Match = { ...whole, innings: whole.innings!.map((i) => ({ ...i, ball_by_ball: undefined })) };

beforeEach(() => {
  went.length = 0;
  log = { data: whole.innings!.flatMap((i) => i.ball_by_ball!), status: "success", errorUpdateCount: 0 };
});
afterEach(cleanup);

const show = () => {
  const { container, queryAllByRole, getByRole } = render(<Scorecard match={match} picked={null} onPick={() => undefined} />);
  const row = (name: string) => getByRole("button", { name: new RegExp(`^${name},(?! profile)`) });
  return { text: () => container.textContent!, row, tap: (name: string) => fireEvent.click(row(name)), profile: () => queryAllByRole("button", { name: /profile/ }) };
};

describe("a scorecard in the app", () => {
  it("marks captain and keeper of both sides, at the crease or not", () => {
    const { text } = show();
    expect(text()).toContain("Did not bat: Tara Bose (c), Nila Sen, Uma Das (wk)");
    // Of the side that bowls: Max Stone leads it, Kit Moor keeps, and both had a bowl.
    expect(text()).toContain("Max Stone (c)");
    expect(text()).toContain("Kit Moor (wk)");
    expect(text()).not.toMatch(/Asha Rao \(|Jo Hill \(/);
  });

  it("opens under a bowler what their balls brought, one at a time, with the way to their page", () => {
    const { text, row, tap, profile } = show();
    expect(row("Jo Hill").getAttribute("aria-expanded")).toBe("false");
    tap("Jo Hill");
    expect(row("Jo Hill").getAttribute("aria-expanded")).toBe("true");
    expect(text()).toContain("0 dots, 0 fours, 0 sixes, 0 wides, 0 no-balls");
    expect(went).toEqual([]);
    tap("Max Stone, captain");
    expect(profile()).toHaveLength(1);
    fireEvent.click(profile()[0]!);
    expect(went).toEqual(["/players/Away-3"]);
    tap("Max Stone, captain");
    expect(text()).not.toContain("dots");
  });

  it("says nothing of dots where nobody logged the balls: the way to the player is still there", () => {
    log = { data: [], status: "success", errorUpdateCount: 0 };
    const { text, tap, profile } = show();
    tap("Jo Hill");
    expect(text()).not.toMatch(/dots|waits/);
    expect(profile()).toHaveLength(1);
  });

  it("waits for the log, and says so when it does not come", () => {
    log = { status: "pending", errorUpdateCount: 0 };
    const waiting = show();
    waiting.tap("Jo Hill");
    expect(waiting.text()).toContain("waits");
    cleanup();
    log = { status: "error", error: new Error("network"), errorUpdateCount: 1 };
    const failed = show();
    failed.tap("Jo Hill");
    expect(failed.text()).toContain("Check your connection and try again.");
  });

  it("leads from a batter to their page, as before", () => {
    const { tap } = show();
    tap("Asha Rao");
    expect(went).toEqual(["/players/Home-1"]);
  });
});
