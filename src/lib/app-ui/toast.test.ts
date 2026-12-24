import { expect, it, vi } from "vitest";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

const heard = vi.hoisted((): string[] => []);

vi.mock("../../../mobile/node_modules/react-native", () => ({ AccessibilityInfo: { announceForAccessibility: (text: string) => heard.push(text) } }));
vi.mock("../../../mobile/node_modules/zustand/esm/index.mjs", () => vi.importActual("zustand"));
vi.mock("../../../mobile/src/bridge/haptics", () => ({ play: () => undefined, playIfQuiet: () => undefined }));

// Not for the type checker: React Native's types are the app's own.
const { toast, useToasts } = (await import("../../../mobile/src/bridge/toast" as string)) as { toast: Record<"error" | "success", (text: string, more?: { description?: string }) => void>; useToasts: { getState: () => { toasts: { message: string }[] }; setState: (is: { toasts: [] }) => void } };

it("is read out whole: what went wrong, and why", () => {
  toast.error("Your name is not in", { description: "Could not reach the server. Try again." });
  toast.success("Your name is in");
  expect(heard).toEqual(["Your name is not in. Could not reach the server. Try again.", "Your name is in"]);
});

it("no longer says that the server could not be reached once something got through", () => {
  const shown = () => useToasts.getState().toasts.map((t) => t.message);
  useToasts.setState({ toasts: [] });
  toast.error("Asha Rao is in a team already");
  toast.error(NETWORK_ERROR_MESSAGE);
  // The answer was lost, and what it was about is there after all.
  toast.success("The trade is recorded");
  expect(shown()).toEqual(["Asha Rao is in a team already", "The trade is recorded"]);
});
