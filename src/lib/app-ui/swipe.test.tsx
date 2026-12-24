// @vitest-environment node
import { useState, type ComponentType, type ReactNode, type Ref } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";

// As in `app-files/file-list.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, render } = await import("@testing-library/react");

const APP = "../../../mobile";
const TABS = ["Kites", "Owls", "Both"].map((value) => ({ value }));
type Of = { children: ReactNode };

/** The app's own on such a phone, and a finger on it. */
async function phone(os: "android" | "ios") {
  vi.resetModules();
  const { finger } = await import("./__fixtures__/finger");
  const Box = ({ children }: Of) => children;
  const ScrollView = ({ children, ref }: Of & { ref?: Ref<HTMLDivElement> }) => <div ref={ref} data-testid="scrolls">{children}</div>;
  vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
  vi.doMock(`${APP}/node_modules/react-native`, () => ({
    Platform: { OS: os }, ScrollView, View: Box, Modal: Box, KeyboardAvoidingView: Box, Pressable: () => null, RefreshControl: () => null,
    Keyboard: { addListener: () => ({ remove: () => undefined }) }, StyleSheet: { absoluteFill: {} }, useWindowDimensions: () => ({ width: 360, height: 800 }),
  }));
  vi.doMock(`${APP}/node_modules/react-native-safe-area-context`, () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) }));
  vi.doMock(`${APP}/node_modules/expo-router`, () => ({ useIsFocused: () => true }));
  vi.doMock(`${APP}/node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs`, () => ({ X: () => null }));
  vi.doMock("@/bridge/haptics", () => ({ play: () => undefined, felt: () => undefined }));
  vi.doMock("@/bridge/toast", () => ({ toast: {} }));
  vi.doMock("@/links/back-preview", () => ({ BackFinger: null }));
  vi.doMock(`${APP}/src/ui/keyboard-room`, () => ({ UnderKeyboard: Box, useKeyboardRoom: () => ({ room: 0 }) }));
  for (const [file, of] of [["text", { T: Box }], ["theme", { useColors: () => ({}) }], ["button", { IconButton: () => null }], ["toaster", { Toaster: () => null }]] as const) vi.doMock(`${APP}/src/ui/${file}`, () => of);
  // Not for the type checker: what they are made of is the app's, and has its own types there.
  const { Swipe } = (await import("../../../mobile/src/ui/swipe" as string)) as { Swipe: ComponentType<Of & { items: typeof TABS; value: string; onChange: (value: string) => void }> };
  const { Screen } = (await import("../../../mobile/src/ui/screen" as string)) as { Screen: ComponentType<Of> };
  const { Sheet } = (await import("../../../mobile/src/ui/sheet" as string)) as { Sheet: ComponentType<Of & { open: boolean; title: string; onClose: () => void }> };
  const Lists = ({ items = TABS, first = "Kites" }: { items?: typeof TABS; first?: string }) => {
    const [value, setValue] = useState(first);
    return <Swipe items={items} value={value} onChange={setValue}><p>{value}</p></Swipe>;
  };
  return { finger, Lists, Screen, Sheet, shown: () => document.querySelector("p")!.textContent };
}

const scrolledTo = vi.fn();
beforeEach(() => { scrolledTo.mockReset(); Object.assign(HTMLElement.prototype, { scrollTo: scrolledTo }); });
afterEach(cleanup);

describe("a finger along lists beside each other", () => {
  it("opens the next one and the one before, and nothing past the ends", async () => {
    const { finger, Lists, shown } = await phone("ios");
    render(<Lists />);
    finger(200);
    expect(shown()).toBe("Kites");
    finger(-200);
    expect(shown()).toBe("Owls");
    finger(-200);
    finger(-200);
    expect(shown()).toBe("Both");
    finger(200);
    expect(shown()).toBe("Owls");
  });

  it("is the phone's own back from the very side of an Android phone", async () => {
    const { finger, Lists, shown } = await phone("android");
    render(<Lists first="Owls" />);
    finger(200, 10);
    finger(-200, 350);
    expect(shown()).toBe("Owls");
    finger(200, 40);
    expect(shown()).toBe("Kites");
  });

  it("does nothing where there is no choice", async () => {
    const { finger, Lists, shown } = await phone("android");
    render(<Lists items={[]} />);
    finger(-200);
    expect(shown()).toBe("Kites");
  });

  // Turned far down one list, the next one stood in its middle, and its name was out of sight.
  it.each(["android", "ios"] as const)("reads the next one from its top, on a page and in a sheet (%s)", async (os) => {
    const { finger, Lists, Screen, Sheet, shown } = await phone(os);
    render(<Screen><Lists /></Screen>);
    finger(50);
    expect(scrolledTo).not.toHaveBeenCalled();
    finger(-200);
    expect([shown(), ...scrolledTo.mock.calls]).toEqual(["Owls", [{ y: 0, animated: false }]]);
    cleanup();

    render(<Sheet open title="Squads" onClose={() => undefined}><Lists /></Sheet>);
    scrolledTo.mockReset();
    finger(-200);
    expect([shown(), ...scrolledTo.mock.calls]).toEqual(["Owls", [{ y: 0, animated: false }]]);
  });
});
