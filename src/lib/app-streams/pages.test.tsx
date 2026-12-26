// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `remote.test.tsx`: a document for the pages, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");

const MATCH = "11111111-2222-4333-8444-000000000001";
/** Who follows the live score, and how often the whole match was read. */
let hear: ((doc: Record<string, unknown>) => void)[] = [];
const reads: string[] = [];
let status = "live";

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/env", "data/streams", "invite/invited", "matches/match-words", "ui/button", "ui/detail", "ui/go", "ui/list", "ui/sheet", "ui/states", "ui/text"].map((name) => `@/${name}`),
  ...["by-itself", "give-link", "how-to", "look", "match-grounds", "match-sponsors", "more", "on-air", "on-stream", "remote", "settings", "streamers", "use-desk", "use-runs"].map((name) => `@/streams/${name}`),
  "~/lib/auth",
]) vi.doMock(file, () => new Proxy(parts, { get: (of, name) => (name === "useLocalSearchParams" ? () => ({ id: MATCH }) : (of as Record<string | symbol, unknown>)[name]) }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => ({}) }));
vi.doMock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, _table: string, _id: string, { next }: { next: (typeof hear)[number] }) => { hear.push(next); return () => { hear = hear.filter((n) => n !== next); }; },
}));
vi.doMock("~/app/matches/queries", () => ({
  getMatch: (id: string) => { reads.push(id); return Promise.resolve({ data: { ...DEMO_MATCH_DETAILS, id, status, innings: [{ innings_number: 1 }] }, error: null }); },
}));

const PAGES = "../../../mobile/src/app/matches/[id]";
const { default: Stream } = (await import(`${PAGES}/stream` as string)) as { default: ComponentType };
const { default: Graphics } = (await import(`${PAGES}/graphics` as string)) as { default: ComponentType };

const news = (version: number, more = {}) => act(async () => {
  hear.forEach((next) => next({ ...DEMO_MATCH_STATE, status, innings_number: 1, version, match_rev: "r1", updated_at: "x", refs: {}, overs_changed: [], ...more }));
  await vi.advanceTimersByTimeAsync(5000);
});

beforeEach(() => { vi.useFakeTimers(); hear = []; reads.length = 0; status = "live"; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("reads the match once, not after every ball: the remote lies on the stream's page the whole afternoon", async () => {
  render(<QueryClientProvider client={new QueryClient()}><Stream /><Graphics /></QueryClientProvider>);
  for (let ball = 1; ball <= 6; ball++) await news(ball);
  expect(reads).toHaveLength(1);
  // What it is about has changed: the teams, the toss, the result.
  await news(7, { match_rev: "r2" });
  expect(reads).toHaveLength(2);
  status = "completed";
  await news(8);
  expect(reads).toHaveLength(3);
});
