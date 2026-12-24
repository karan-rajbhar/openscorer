import { expect, it, vi } from "vitest";

const heard = vi.hoisted((): string[] => []);

vi.mock("../../../mobile/node_modules/react-native", () => ({ AccessibilityInfo: { announceForAccessibility: (text: string) => heard.push(text) } }));
vi.mock("../../../mobile/node_modules/zustand/esm/index.mjs", () => vi.importActual("zustand"));
vi.mock("../../../mobile/src/bridge/haptics", () => ({ play: () => undefined, playIfQuiet: () => undefined }));

// Not for the type checker: React Native's types are the app's own.
const { toast } = (await import("../../../mobile/src/bridge/toast" as string)) as { toast: Record<"error" | "success", (text: string, more?: { description?: string }) => void> };

it("is read out whole: what went wrong, and why", () => {
  toast.error("Your name is not in", { description: "Could not reach the server. Try again." });
  toast.success("Your name is in");
  expect(heard).toEqual(["Your name is not in. Could not reach the server. Try again.", "Your name is in"]);
});
