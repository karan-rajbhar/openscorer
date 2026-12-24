// @vitest-environment node
import { createContext, type ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `settings.test.tsx`: the app's pieces need a document, and are drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, render } = await import("@testing-library/react");

const said: string[] = [];
const phone = { OS: "ios" };
Object.assign(parts, {
  Platform: phone, AccessibilityInfo: { announceForAccessibility: (text: string) => said.push(text) },
  UnderKeyboard: createContext({ room: 0, reveal: () => undefined }),
});
const APP = "../../../mobile";
for (const name of ["react-native", "react-native-safe-area-context", "lucide-react-native/dist/esm/lucide-react-native.mjs"]) vi.doMock(`${APP}/node_modules/${name}`, () => parts);
for (const name of ["button", "keyboard-room", "text", "theme"]) vi.doMock(`${APP}/src/ui/${name}`, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

type Piece = ComponentType<{ label: string; error?: string | null; problem?: string | null }>;
const { Dock } = (await import(`${APP}/src/ui/dock`)) as { Dock: Piece };
const { Field } = (await import(`${APP}/src/ui/field`)) as { Field: Piece };

beforeEach(() => { cleanup(); said.length = 0; phone.OS = "ios"; });

// Android reads such a line by itself (`accessibilityLiveRegion`); an iPhone stayed silent.
describe.each([
  ["why the button did not work", Dock, "problem"],
  ["what is wrong with a field", Field, "error"],
])("%s", (_what, Piece, as) => {
  /** It fails, is put right, and fails again. */
  const fails = () => {
    const page = render(<Piece label="Name" />);
    for (const words of ["Type a name", "Type a name", null, "Type a name"]) page.rerender(<Piece label="Name" {...{ [as]: words }} />);
  };

  it("is read out on an iPhone, each time it comes", () => {
    fails();
    expect(said).toEqual(["Type a name", "Type a name"]);
  });

  it("is not read twice on Android", () => {
    phone.OS = "android";
    fails();
    expect(said).toEqual([]);
  });
});
