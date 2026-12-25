// @vitest-environment node
import type { ComponentType } from "react";
import { expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";
import { OFFICER, SUPPORT_EMAIL } from "../legal/text";

// As in `settings.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const did: string[] = [];
const who = { user: null as { id: string; user_metadata: { full_name: string } } | null };
Object.assign(parts, {
  useAuth: () => ({ user: who.user }), useScrollToTop: () => undefined,
  SITE_URL: "https://site.example", ReportsRow: () => null, EntityCard: () => null, Avatar: () => null,
  ScreenTitle: () => null, useTabInsets: () => ({ top: 0, bottom: 0 }),
  go: (path: string) => did.push(path),
});
const APP = "../../../mobile";
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/env", "reports/reports-row"].map((name) => `@/${name}`),
  ...["avatar", "entity", "go", "list", "screen", "theme"].map((name) => `@/ui/${name}`),
  "~/lib/auth",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { default: More } = (await import(`${APP}/src/app/(tabs)/more`)) as { default: ComponentType };

// India's rules want the name of the Grievance Officer and where to write one step from Home: this is that step.
it.each([["a visitor", null], ["somebody signed in", { id: "u1", user_metadata: { full_name: "Asha Rao" } }]])("More tells %s who looks after complaints, and leads to how", (_who, user) => {
  cleanup();
  did.length = 0;
  who.user = user;
  const page = render(<More />);
  expect(page.container.textContent).toContain(`Grievance Officer: ${OFFICER}`);
  expect(page.container.textContent).toContain(SUPPORT_EMAIL);
  fireEvent.click(page.getByTestId("Contact and complaints"));
  expect(did).toEqual(["/contact"]);
});
