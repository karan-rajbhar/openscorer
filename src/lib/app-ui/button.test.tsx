import { render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { expect, it, vi } from "vitest";

/** How many lines its words may take before they are cut. */
const drawn = vi.hoisted(() => ({ lines: undefined as number | undefined }));
interface Of { children?: ReactNode; numberOfLines?: number }

vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
vi.mock("../../../mobile/node_modules/react-native", () => ({ ActivityIndicator: () => null, View: ({ children }: Of) => children }));
vi.mock("../../../mobile/src/ui/press", () => ({ Press: ({ children }: Of) => children }));
vi.mock("../../../mobile/src/ui/text", () => ({ T: ({ children, numberOfLines }: Of) => { drawn.lines = numberOfLines; return children; } }));
vi.mock("../../../mobile/src/ui/theme", () => ({ radius: {}, TOUCH: 48, useColors: () => ({}) }));

const { Button } = (await import("../../../mobile/src/ui/button" as string)) as { Button: ComponentType<{ label: string; wide?: boolean; onPress: () => void }> };

// "Draw from", "International", "wicketkeepers XI": measured in the app's font at 1.4 times its size, on a phone 320 wide.
it("a wide button has three lines for a name, which the largest letters need on a small phone", () => {
  const { container } = render(<Button wide label="Draw from International wicketkeepers XI" onPress={() => undefined} />);
  expect(container).toHaveTextContent("Draw from International wicketkeepers XI");
  expect(drawn.lines).toBe(3);
});
