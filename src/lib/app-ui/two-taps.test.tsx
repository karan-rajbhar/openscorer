// @vitest-environment node
import { useState, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `read-out.test.tsx`. The app's own button, row and key, over a phone made of plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, render } = await import("@testing-library/react");

interface Of { testID: string; disabled?: boolean; onPress?: () => void; children?: ReactNode }
Object.assign(parts, {
  Pressable: ({ testID, disabled, onPress, children }: Of) => <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>{children}</button>,
  felt: (_feel: string, what: () => void) => what(),
  default: { createAnimatedComponent: (piece: unknown) => piece },
  useReducedMotion: () => true,
  alpha: () => "",
});
const APP = "../../../mobile";
for (const name of ["react-native", "react-native-reanimated", "lucide-react-native/dist/esm/lucide-react-native.mjs"]) vi.doMock(`${APP}/node_modules/${name}`, () => parts);
for (const name of ["card", "switch", "text", "theme"]) vi.doMock(`${APP}/src/ui/${name}`, () => parts);
vi.doMock("@/bridge/haptics", () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

type Piece = ComponentType<{ testID: string; label?: string; title?: string; busy?: boolean; disabled?: boolean; onPress: () => void }>;
const { Button } = (await import(`${APP}/src/ui/button`)) as { Button: Piece };
const { Row } = (await import(`${APP}/src/ui/list`)) as { Row: Piece };
const { Press } = (await import(`${APP}/src/ui/press`)) as { Press: Piece };

const sent = vi.fn();
/** As a sheet has it that keeps for itself whether it is sending. */
function Sends({ as: Piece, ...rest }: { as: Piece } & Omit<ComponentProps<Piece>, "testID" | "onPress">) {
  const [busy, setBusy] = useState(false);
  return <Piece {...rest} testID="it" disabled={busy} onPress={() => { setBusy(true); sent(); }} />;
}
const tap = () => document.querySelector("button")!.click();

beforeEach(() => { cleanup(); sent.mockClear(); });

// A phone that is busy hands on all the taps that waited, one after the other, and draws only then.
describe.each([
  ["a button", Button, { label: "Save" }],
  ["a row", Row, { title: "Remove the photo" }],
] as const)("%s", (_what, piece, words) => {
  it("sends once for two taps that came before it could be drawn grey", () => {
    render(<Sends as={piece} {...words} />);
    act(() => { tap(); tap(); });
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("takes the next tap as one of its own", async () => {
    const Piece = piece as Piece;
    render(<Piece {...words} testID="it" onPress={sent} />);
    for (let n = 0; n < 3; n += 1) await act(async () => tap());
    expect(sent).toHaveBeenCalledTimes(3);
  });
});

it("a key of the score counts each tap: two that waited are two balls", () => {
  render(<Press testID="it" onPress={sent} />);
  act(() => { tap(); tap(); });
  expect(sent).toHaveBeenCalledTimes(2);
});
