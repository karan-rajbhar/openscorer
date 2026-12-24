// @vitest-environment node
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const APP = "../../../mobile";
/** How much of the page Android's keyboard covers. */
const keyboard = { room: 0 };
/** What the page leaves free at its end. */
let end: unknown;

/** Of several styles the phone takes the last that says something. */
const ScrollView = ({ contentContainerStyle }: { contentContainerStyle: object[] }) => {
  end = (Object.assign({}, ...contentContainerStyle) as { paddingBottom: unknown }).paddingBottom;
  return null;
};
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/react-native`, () => ({ ScrollView, View: () => null, RefreshControl: () => null, Platform: { OS: "android" } }));
vi.doMock(`${APP}/node_modules/react-native-safe-area-context`, () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) }));
vi.doMock("@/bridge/haptics", () => ({ play: () => undefined }));
vi.doMock("@/bridge/toast", () => ({ toast: {} }));
for (const file of [`${APP}/src/ui/keyboard-room`, "@/ui/keyboard-room"]) vi.doMock(file, () => ({ UnderKeyboard: ({ children }: { children: unknown }) => children, useKeyboardRoom: () => keyboard }));
vi.doMock(`${APP}/src/ui/text`, () => ({ T: () => null }));
vi.doMock(`${APP}/src/ui/theme`, () => ({ useColors: () => ({}) }));

// Not for the type checker: what it is made of is the app's, and has its own types there.
const { Screen } = (await import("../../../mobile/src/ui/screen" as string)) as { Screen: ComponentType<{ contentContainerStyle?: object }> };

const endOf = (room: number, style?: object) => {
  keyboard.room = room;
  renderToStaticMarkup(<Screen contentContainerStyle={style} />);
  return end;
};

describe("the end of a page of the phone app", () => {
  it("has room for the keyboard, also over a dock: the last field could not be scrolled above it", () => {
    expect(endOf(232)).toBe(264);
    expect(endOf(232, { paddingBottom: 16 })).toBe(264);
  });

  it("is as the page asks for without one", () => {
    expect(endOf(0)).toBe(56);
    expect(endOf(0, { paddingBottom: 16 })).toBe(16);
  });
});
