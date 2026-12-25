// @vitest-environment node
import { useLayoutEffect, type ComponentType, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { playedMatch } from "~/test/played-match";

/**
 * "Where the runs came from" on a match's Stats in the app, as one uses it;
 * its sums and words: `shot-field.test.ts`.
 */

// As in `player-picker.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");

const APP = "../../../mobile";
interface Of { children?: ReactNode; accessibilityLabel?: string; onLayout?: (e: { nativeEvent: { layout: { width: number } } }) => void }
/** As wide as a card has room for on a phone of 320. */
const View = ({ children, accessibilityLabel, onLayout }: Of) => {
  useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { width: 256 } } }), [onLayout]);
  return <div aria-label={accessibilityLabel}>{children}</div>;
};
const own: Record<string, unknown> = {
  View,
  useColors: () => ({ mutedText: "hsl(0, 0%, 42%)" }), alpha: (color: string) => color, font: {},
  Segmented: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (value: string) => void }) => items.map((i) => <button key={i.value} type="button" onClick={() => onChange(i.value)}>{i.label}</button>),
  default: ({ children }: Of) => <svg data-testid="field">{children}</svg>,
  G: ({ children }: Of) => <g>{children}</g>, Text: ({ children }: Of) => <text>{children}</text>,
};
const page = new Proxy(own, {
  get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name],
  has: (_of, name) => name !== "then",
});
for (const file of [
  ...["react-native", "react-native-svg", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "card", "list", "sheet", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { Shots } = (await import(`${APP}/src/matches/shots` as string)) as { Shots: ComponentType<{ match: Match; log: undefined }> };

afterEach(cleanup);

const played = (places: (string | null)[]) => playedMatch({
  match: { overs_per_innings: 5 }, players: 4, names: [["Asha Rao", "Meera Iyer"], ["Lee Brook", "Jo Hill"]],
  begin: places.map((shot_zone, i) => ({ runs_scored: i === places.length - 1 ? 1 : 4, shot_zone })),
});
const show = (match: Match) => {
  const { container, queryByTestId, getByTestId, getByLabelText } = render(<Shots match={match} log={undefined} />);
  return { all: () => container.textContent, field: () => queryByTestId("field"), said: () => getByLabelText(/^Runs in each part/).getAttribute("aria-label"), tap: (id: string) => fireEvent.click(getByTestId(id)) };
};

describe("where the runs came from, on a match's Stats", () => {
  it("is not there as long as no shot has a place", () => {
    expect(show(played([null, null])).all()).toBe("");
  });

  it("names whose runs they are, and every part of the field", () => {
    const { all, said } = show(played(["cover", "cover"]));
    expect(all()).toMatch(/^Where the runs came fromRTG \d+\/\d+/);
    expect(all()).toMatch(/5Cover/);
    expect(all()).toMatch(/0Mid-wicket/);
    expect(all()).toContain("Off side5Leg side0");
    expect(said()).toBe("Runs in each part of the field: Cover 5");
  });

  it("is that of one batter, when they are chosen, and of all again", () => {
    // Four and one by Asha, then four by Meera.
    const match = played(["cover", "cover"]);
    const third = match.innings![0]!.ball_by_ball![2]!;
    Object.assign(third, { runs_scored: 4, shot_zone: "long_on" });
    const { said, tap } = show(match);
    expect(said()).toContain("Cover 5, Long on 4");
    tap("pick-batter");
    tap("batter-Home-2");
    expect(said()).toBe("Runs in each part of the field: Long on 4");
    tap("pick-batter");
    tap("batter-all");
    expect(said()).toContain("Cover 5, Long on 4");
  });
});
