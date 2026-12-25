/**
 * Whoever may not score is led from the scoring page to the match, and hears
 * why: the link of an invitation that was taken back leads there too.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RAVI = { id: "ravi", email: "ravi@example.com" };
const here = vi.hoisted(() => ({
  /** `invite`: in the phone app the link's own is among them. */
  params: { id: "m1" } as { id: string; invite?: string },
  user: null as { id: string; email: string } | null,
  /** What the server says with the scoring state; null: nothing yet. */
  server: null as boolean | null,
  replace: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: here.replace };
  return { useParams: () => here.params, useRouter: () => router };
});
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: here.user, loading: false }) }));
vi.mock("~/lib/firebase/client", () => ({
  getFirebaseDb: () => ({}),
  createClient: () => ({ rpc: async () => ({ data: false, error: null }) }),
}));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => undefined, readDoc: async () => null }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("~/app/matches/queries", async (real) => ({
  ...(await real<object>()),
  getScoringState: () =>
    here.server === null
      ? new Promise(() => undefined)
      : Promise.resolve({ data: null, error: "not read here", access: { uid: "ravi", canScore: here.server } }),
}));

import { toast } from "sonner";
import { useScoringScreen } from "./use-scoring-screen";

/** The scoring page, opened by a link. `kept`: what was answered before, on another page. */
function open(kept?: boolean) {
  const client = new QueryClient();
  if (kept !== undefined) client.setQueryData(["isMatchAdmin", "m1", "ravi"], kept);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useScoringScreen(), { wrapper }).result;
}
const said = () => vi.mocked(toast.info).mock.calls.map(([title, more]) => `${String(title)}. ${String(more?.description)}`);
const WHY = "You cannot score this match. If you were invited, the invitation no longer holds or is for another email. Ask whoever sent you the link.";

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(here, { params: { id: "m1" }, user: RAVI, server: null });
});
afterEach(cleanup);

describe("somebody who may not score the match", () => {
  it("is led to it, and hears why and whom to ask", async () => {
    open();
    await waitFor(() => expect(here.replace).toHaveBeenCalledWith("/matches/m1"));
    expect(said()).toEqual([WHY]);
  });

  it("hears nothing signed out: they came to watch", async () => {
    here.user = null;
    open();
    await waitFor(() => expect(here.replace).toHaveBeenCalledWith("/matches/m1"));
    expect(said()).toEqual([]);
  });

  // The app's match page says whom that one is for, and offers the other account.
  it("hears it in the app of their own invitation, not of somebody else's", async () => {
    here.params = { id: "m1", invite: "noor@example.com" };
    open();
    await waitFor(() => expect(here.replace).toHaveBeenCalledWith("/matches/m1?invite=noor@example.com"));
    expect(said()).toEqual([]);
    cleanup();
    here.params = { id: "m1", invite: RAVI.email };
    open();
    await waitFor(() => expect(said()).toEqual([WHY]));
  });
});

// They looked at the match, were made a scorer, and opened the link they were sent.
describe("somebody who could not score it a minute ago", () => {
  it("is not sent away before the server has said so again", async () => {
    here.server = true;
    const screen = open(false);
    await waitFor(() => expect(screen.current.isScorer).toBe(true));
    expect(here.replace).not.toHaveBeenCalled();
    expect(said()).toEqual([]);
  });

  it("is when it has", async () => {
    here.server = false;
    open(false);
    await waitFor(() => expect(here.replace).toHaveBeenCalledWith("/matches/m1"));
    expect(said()).toEqual([WHY]);
  });
});
