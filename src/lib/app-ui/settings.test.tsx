// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `sign-in.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const did: string[] = [];
const who = { user: null as { id: string; email: string } | null };
Object.assign(parts, {
  useAuth: () => ({ user: who.user, signOut: () => Promise.resolve() }),
  SITE_URL: "https://site.example", OWN_VERSION: "9.9.9", isNewer: () => false,
  useLockScreenSwitch: () => ({ on: false }), SwitchRow: ({ title }: { title: string }) => <p>{title}</p>,
  go: (path: string) => did.push(path), writeToUs: () => did.push("mail"),
  // Laid out as on the phone: which card a row stands on.
  List: ({ children }: { children: React.ReactNode }) => <ul>{children}</ul>,
});
const APP = "../../../mobile";
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/env", "bridge/toast", "data/account", "data/newest-app", "home/newer-app", "links/site-page", "live/use-lock-screen", "feel/feel-sheet", "legal/write-to-us"].map((name) => `@/${name}`),
  ...["button", "go", "list", "sheet", "text", "theme"].map((name) => `@/ui/${name}`),
  "~/lib/auth", "~/lib/offline-queue", "~/lib/stores/usePreferencesStore",
]) vi.doMock(file, () => parts);
vi.doMock("@/ui/screen", () => ({ Screen: parts.View }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { default: Settings } = (await import(`${APP}/src/app/settings`)) as { default: ComponentType };
const open = () => render(<Settings />);
const tap = (page: ReturnType<typeof open>, row: string) => fireEvent.click(page.getByTestId(row));

beforeEach(() => { cleanup(); did.length = 0; who.user = null; });

describe("the app's settings", () => {
  it("have the texts and our mail for everybody, and nothing of an account for who has none", () => {
    const page = open();
    for (const row of ["Privacy policy", "Terms", "Write to us"]) tap(page, row);
    expect(did).toEqual(["/privacy", "/terms", "mail"]);
    expect(page.container.textContent).toContain("support@openscorer.in");
    expect(page.container.textContent).not.toMatch(/blocked|Delete|Sign out/);
  });

  it("lead to whom one blocked, and, last and on a card of its own, to deleting the account", () => {
    who.user = { id: "u1", email: "asha@example.com" };
    const page = open();
    tap(page, "People you blocked");
    tap(page, "delete-account");
    expect(did).toEqual(["/blocked", "/account/delete"]);
    const row = page.getByTestId("delete-account");
    expect([...page.container.querySelectorAll("button")].at(-1)).toBe(row);
    expect(row.closest("ul")!.querySelectorAll("button")).toHaveLength(1);
  });
});
