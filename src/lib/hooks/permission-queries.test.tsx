import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The browser client as it is a moment after load: the page already knows
 * the user (from the session cookie) but Firebase Auth has not restored its
 * current user yet, so a check that relies on it answers for nobody.
 */
const firebaseCurrentUser: string | null = null;
const line = { down: false };
const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) => {
  if (line.down) return { data: null, error: { message: "offline" } };
  const uid =
    typeof args.p_user_id === "string" ? args.p_user_id : firebaseCurrentUser;
  return { data: uid === "creator", error: null };
});
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => ({ rpc }),
  getFirebaseDb: vi.fn(),
}));

const myClubs = vi.fn(async () => [
  { id: "c1", name: "Riverside CC", role: "member" as const },
]);
vi.mock("~/app/matches/club-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/app/matches/club-data")>()),
  fetchMyClubs: () => myClubs(),
}));

import {
  useCanDeleteMatchQuery,
  useCanProduceOverlayQuery,
  useMatchAdminQuery,
  useMatchClubChoices,
} from "./useMatchQueries";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("permission checks right after load", () => {
  it("know the match's creator before Firebase Auth restores its user", async () => {
    const admin = renderHook(() => useMatchAdminQuery("m1", "creator"), { wrapper });
    const del = renderHook(() => useCanDeleteMatchQuery("m1", "creator"), { wrapper });
    await waitFor(() => expect(admin.result.current.data).toBe(true));
    await waitFor(() => expect(del.result.current.data).toBe(true));
    for (const [, args] of rpc.mock.calls) {
      expect(args).toMatchObject({ p_match_id: "m1", p_user_id: "creator" });
    }
  });

  it("still say no for someone else", async () => {
    const { result } = renderHook(() => useMatchAdminQuery("m1", "viewer"), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(false));
  });
});

describe("who may run the graphics of a match's stream", () => {
  it("is not told no because the line was down for a moment", async () => {
    line.down = true;
    const { result } = renderHook(
      () => useCanProduceOverlayQuery("m1", "creator"),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    line.down = false;
    await result.current.refetch();
    await waitFor(() => expect(result.current.data).toBe(true));
  });

  // They looked at the stream's page, were invited, and opened the link.
  it("is asked again by the next page after a no, not after a yes", async () => {
    const client = new QueryClient();
    const open = async (says: boolean) => {
      const { result, unmount } = renderHook(
        () => useCanProduceOverlayQuery("m1", "viewer"),
        {
          wrapper: ({ children }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
          ),
        },
      );
      await waitFor(() => expect(result.current.data).toBe(says));
      unmount();
    };
    rpc.mockClear();
    await open(false);
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await open(true);
    await open(true);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe("Add to club", () => {
  const match = { id: "m1", club_id: null, tournament_id: null };

  it("is offered to whoever may delete the match, with their clubs", async () => {
    const { result } = renderHook(
      () => useMatchClubChoices(match, "creator", true, true),
      { wrapper },
    );
    await waitFor(() => expect(result.current.choosable).toHaveLength(1));
    expect(result.current.offer).toBe(true);
  });

  it("is not offered to a co-scorer, whom setMatchClub would refuse", async () => {
    myClubs.mockClear();
    rpc.mockClear();
    const { result } = renderHook(
      () => useMatchClubChoices(match, "coscorer", true, true),
      { wrapper },
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        "can_delete_match",
        expect.objectContaining({ p_user_id: "coscorer" }),
      ),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toMatchObject({ offer: false, choosable: [] });
    expect(myClubs).not.toHaveBeenCalled();
  });
});
