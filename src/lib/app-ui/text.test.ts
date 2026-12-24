import { act, cleanup, render, renderHook } from "@testing-library/react";
import { createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The phone, and what its text was asked to draw. */
const phone = vi.hoisted(() => ({ os: "android", fontScale: 1, changed: new Set<() => void>(), drawn: [] as Array<Record<string, unknown>> }));

vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
vi.mock("../../../mobile/node_modules/react-native", () => ({
  Platform: { get OS() { return phone.os; } },
  Dimensions: {
    get: () => ({ fontScale: phone.fontScale }),
    addEventListener: (_: string, changed: () => void) => { phone.changed.add(changed); return { remove: () => phone.changed.delete(changed) }; },
  },
  StyleSheet: { flatten: (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) as object },
  Text: (props: Record<string, unknown>) => { phone.drawn.push(props); return null; },
}));
vi.mock("../../../mobile/src/ui/theme", () => ({ font: {}, useColors: () => ({ foreground: "black", mutedText: "grey" }) }));

// Not for the type checker: React Native's types are the app's own.
const { T, useSizeInBar } = (await import("../../../mobile/src/ui/text" as string)) as { T: ComponentType<Record<string, unknown>>; useSizeInBar: (size: number) => number };

/** What the phone's own text was given last. */
const last = () => {
  const { style, ...props } = phone.drawn.at(-1)!;
  const { fontSize, lineHeight, color } = (Array.isArray(style) ? Object.assign({}, ...style.flat(9).filter(Boolean)) : style) as Record<string, unknown>;
  return { scales: props.allowFontScaling !== false, most: props.maxFontSizeMultiplier, fontSize, lineHeight, color };
};
const drawn = (os: string, fontScale: number, props: Record<string, unknown> = {}) => {
  Object.assign(phone, { os, fontScale });
  render(createElement(T, props, "Harbour Kites"));
  return last();
};

beforeEach(() => { phone.drawn = []; });
afterEach(cleanup);

describe("text on a phone set to larger letters", () => {
  // Android limits the letters to 1.4 times, but not the line they stand in.
  it("grows letters and line by the same, on Android by itself", () => {
    expect(drawn("android", 2)).toMatchObject({ scales: false, fontSize: 16 * 1.4, lineHeight: 22 * 1.4, color: "black" });
    expect(drawn("android", 1.3, { v: "title" })).toMatchObject({ scales: false, fontSize: 28 * 1.3, lineHeight: 34 * 1.3 });
    expect(drawn("android", 0.85)).toMatchObject({ scales: false, fontSize: 16 * 0.85, lineHeight: 22 * 0.85 });
  });

  it("goes by the most a text may grow, and by its own size", () => {
    expect(drawn("android", 2, { maxFontSizeMultiplier: 1.1, style: [false, { fontSize: 40, lineHeight: 44 }] })).toMatchObject({ fontSize: 44, lineHeight: 44 * 1.1 });
    // Not to grow at all is for its line too.
    expect(drawn("android", 2, { maxFontSizeMultiplier: 1 })).toMatchObject({ scales: false, fontSize: 16, lineHeight: 22 });
  });

  it("leaves a text alone that never grows", () => {
    expect(drawn("android", 2, { allowFontScaling: false })).toMatchObject({ scales: false, fontSize: 16, lineHeight: 22 });
  });

  it("leaves it to an iPhone, which does both", () => {
    expect(drawn("ios", 2)).toMatchObject({ scales: true, most: 1.4, fontSize: 16, lineHeight: 22 });
  });

  it("asks for less where the phone enlarges without end", () => {
    const asks = (fontScale: number) => {
      phone.fontScale = fontScale;
      return renderHook(() => useSizeInBar(20)).result.current;
    };
    expect([0.85, 1, 1.4, 2].map(asks)).toEqual([20, 20, 20, 14]);
  });

  it("follows the setting while the app is open", () => {
    drawn("android", 1);
    expect(last()).toMatchObject({ fontSize: 16, lineHeight: 22 });
    phone.fontScale = 1.25;
    act(() => phone.changed.forEach((tell) => tell()));
    expect(last()).toMatchObject({ scales: false, fontSize: 20, lineHeight: 27.5 });
  });
});
