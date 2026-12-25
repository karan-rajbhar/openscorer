// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `remote.test.tsx`: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, render } = await import("@testing-library/react");

/** Who looks, and whether they run the graphics. */
const here = { user: null as { id: string } | null, may: false };
let live = false;
Object.assign(parts, {
  StreamSettings: ({ live: above }: { live: boolean }) => <i data-testid="settings">{above ? "without the remote" : "with it"}</i>, MoreRow: () => <i data-testid="more" />,
  OnStream: ({ children }: { children: ReactNode }) => <>{children}</>, ByHandRow: () => <i data-testid="remote" />, isLive: () => live,
  Detail: ({ children }: { children: (match: unknown) => ReactNode }) => children(DEMO_MATCH_DETAILS),
  useAuth: () => ({ user: here.user, loading: false }),
  useRuns: () => ({ scores: false, may: here.may, asked: { data: here.user ? here.may : undefined }, state: "ready" }),
  useDesk: () => ({ now: {} }), useLinkCode: () => ({}),
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/env", "data/streams", "invite/invited", "matches/match-words", "ui/button", "ui/detail", "ui/go", "ui/list", "ui/sheet", "ui/states", "ui/text"].map((name) => `@/${name}`),
  ...["by-itself", "give-link", "how-to", "look", "match-grounds", "match-sponsors", "more", "on-air", "on-stream", "settings", "streamers", "use-desk", "use-runs"].map((name) => `@/streams/${name}`),
  "~/lib/auth", "~/lib/hooks/useMatchQueries",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { default: StreamPage } = (await import("../../../mobile/src/app/matches/[id]/stream" as string)) as { default: ComponentType };
const text = () => render(<StreamPage />).container.textContent;

beforeEach(() => { cleanup(); live = false; Object.assign(here, { user: { id: "ravi" }, may: false }); });

it("gives everybody what belongs to the link, and the rest to who may", () => {
  const page = render(<StreamPage />);
  expect([page.queryByTestId("settings"), page.queryByTestId("more")].map(Boolean)).toEqual([false, true]);
  cleanup();
  here.may = true;
  const theirs = render(<StreamPage />);
  // It has its own way to More.
  expect([theirs.queryByTestId("settings"), theirs.queryByTestId("more")].map(Boolean)).toEqual([true, false]);
});

it("has the way to the remote at the top while the match is on, and nowhere twice", () => {
  here.may = true;
  expect(render(<StreamPage />).queryByTestId("remote")).toBeNull();
  cleanup();
  live = true;
  const page = render(<StreamPage />);
  expect(page.getByTestId("remote")).toBeTruthy();
  expect(page.getByTestId("settings").textContent).toBe("without the remote");
});

it("says to somebody whose invitation was taken back that it no longer holds, and whom to ask", () => {
  expect(text()).toContain("by who scores the match or runs its graphics. If you were invited, the invitation no longer holds or is for another email. Ask whoever sent you the link.");
});

it("says nothing of it to who may, nor signed out", () => {
  here.may = true;
  expect(text()).not.toContain("invited");
  cleanup();
  Object.assign(here, { user: null, may: false });
  expect(text()).toContain("by who scores the match or runs its graphics.");
  cleanup();
  expect(text()).not.toContain("invited");
});
