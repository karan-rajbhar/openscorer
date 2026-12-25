/**
 * Two matches' scoring open at once: a link to the second leaves the first
 * one's page beneath it in the phone app. What is open or half filled in on
 * the one is of no concern to the other.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createContext, useContext, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const Which = vi.hoisted(() => ({ context: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useParams: () => useContext(Which.context as React.Context<{ id: string }>), useRouter: () => router };
});
vi.mock("~/lib/auth", () => {
  const signedIn = { user: { id: "scorer" }, loading: false };
  return { useAuth: () => signedIn };
});
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => undefined, readDoc: async () => null }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("~/app/matches/queries", async (real) => ({
  ...(await real<object>()),
  getScoringState: () => new Promise(() => undefined),
}));

import { useScoringScreen } from "./use-scoring-screen";

const Match = createContext({ id: "" });
Which.context = Match;

const scoring = (id: string) => {
  const client = new QueryClient();
  const params = { id };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><Match.Provider value={params}>{children}</Match.Provider></QueryClientProvider>
  );
  return renderHook(() => useScoringScreen(), { wrapper });
};
const openOn = ({ showAddPlayerDialog, showSelectBatsmen, showSelectBowler, showWicketDialog, showPotmDialog }: ReturnType<typeof useScoringScreen>) =>
  ({ showAddPlayerDialog, showSelectBatsmen, showSelectBowler, showWicketDialog, showPotmDialog });
const NOTHING = { showAddPlayerDialog: false, showSelectBatsmen: false, showSelectBowler: false, showWicketDialog: false, showPotmDialog: false };

afterEach(cleanup);

describe("two matches scored on one phone", () => {
  it("keeps to itself what is open", () => {
    const first = scoring("first");
    act(() => {
      first.result.current.setShowSelectBowler(true);
      first.result.current.setShowAddPlayerDialog(true);
    });
    const second = scoring("second");
    expect(openOn(second.result.current)).toEqual(NOTHING);
    act(() => second.result.current.setShowPotmDialog(true));
    second.unmount();
    expect(openOn(first.result.current)).toEqual({ ...NOTHING, showSelectBowler: true, showAddPlayerDialog: true });
  });

  it("keeps to itself how somebody was out", () => {
    const first = scoring("first");
    act(() => {
      first.result.current.setDismissalType("caught");
      first.result.current.setDismissedPlayerId("a1");
      first.result.current.setFielderId("b1");
    });
    const { result } = scoring("second");
    expect([result.current.dismissalType, result.current.dismissedPlayerId, result.current.fielderId]).toEqual(["bowled", null, ""]);
  });

  it("begins with nothing open after one that was left with something open", () => {
    const first = scoring("first");
    act(() => first.result.current.setShowSelectBowler(true));
    first.unmount();
    expect(openOn(scoring("second").result.current)).toEqual(NOTHING);
  });
});
