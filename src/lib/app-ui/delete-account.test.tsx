// @vitest-environment node
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSyncExternalStore, type ComponentType } from "react";
import { expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `settings.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, render } = await import("@testing-library/react");

const phone = { unsent: 0, front: true };
const ears = new Set<() => void>();
const listen = (ear: () => void) => { ears.add(ear); return () => void ears.delete(ear); };
Object.assign(parts, {
  useAuth: () => ({ user: { id: "u1", email: "asha@example.com" }, loading: false }),
  useIsFocused: () => useSyncExternalStore(listen, () => phone.front),
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  getTotalPendingCount: () => phone.unsent,
  getRunAlone: () => Promise.resolve([]),
});
const APP = "../../../mobile";
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "field", "go", "list", "screen", "states", "text"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "~/app/account/actions", "~/lib/auth", "~/lib/offline-queue",
]) vi.doMock(file, () => parts);
for (const own of ["data/in-front", "ui/load-state"]) vi.doMock(`@/${own}`, () => vi.importActual(`${APP}/src/${own}`));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { default: DeleteAccount } = (await import(`${APP}/src/app/account/delete`)) as { default: ComponentType };

it("names the balls that wait when one comes back to it: the page stays, behind the match opened from it", async () => {
  const { container } = await act(async () => render(<QueryClientProvider client={new QueryClient()}><DeleteAccount /></QueryClientProvider>));
  const inFront = (front: boolean) => act(async () => { phone.front = front; ears.forEach((ear) => ear()); });
  expect(container.textContent).not.toContain("been sent");
  for (const [unsent, said] of [[2, "2 balls scored here have not been sent"], [1, "1 ball scored here has not been sent"]] as const) {
    await inFront(false);
    phone.unsent = unsent;
    await inFront(true);
    expect(container.textContent).toContain(said);
  }
  // Sent meanwhile.
  await inFront(false);
  phone.unsent = 0;
  await inFront(true);
  expect(container.textContent).not.toContain("been sent");
});
