import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetMyPlayer,
  keepMyPlayers,
  keptMyPlayers,
  MY_PLAYERS_FRESH_MS,
  noteMyPlayers,
  type MyPlayer,
} from "~/lib/my-players";
import { useMyPlayers } from "./useMyPlayers";

const player = (id: string, name: string): MyPlayer => ({
  id,
  name,
  username: null,
  teams: 2,
  latest: ["Sunday A"],
});
const KEPT = [player("u1", "Rahul Patil")];
const SERVER = [player("u1", "Rahul Patil"), player("u2", "Sagar More")];

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient();
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useMyPlayers", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    localStorage.clear();
    fetchMock = vi.fn(async () => Response.json({ players: SERVER }));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("offers the device's copy at once and asks nothing while it is fresh", async () => {
    keepMyPlayers("me", KEPT, Date.now() - 60_000);
    const { result } = renderHook(() => useMyPlayers("me"), { wrapper });
    expect(result.current).toEqual(KEPT);
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads again behind an old copy, and keeps what the server said", async () => {
    keepMyPlayers("me", KEPT, Date.now() - MY_PLAYERS_FRESH_MS - 1000);
    const { result } = renderHook(() => useMyPlayers("me"), { wrapper });
    // The old copy shows meanwhile.
    expect(result.current).toEqual(KEPT);
    await waitFor(() => expect(result.current).toEqual(SERVER));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(keptMyPlayers("me")?.players).toEqual(SERVER);
  });

  it("asks the server on a device that has no copy", async () => {
    const { result } = renderHook(() => useMyPlayers("me"), { wrapper });
    expect(result.current).toEqual([]);
    await waitFor(() => expect(result.current).toEqual(SERVER));
  });

  it("keeps offering the copy when the server cannot be reached", async () => {
    keepMyPlayers("me", KEPT, Date.now() - MY_PLAYERS_FRESH_MS - 1000);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useMyPlayers("me"), { wrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toEqual(KEPT);
    expect(keptMyPlayers("me")?.players).toEqual(KEPT);
  });

  it("offers a player added on this device at once, without asking the server", async () => {
    keepMyPlayers("me", KEPT, Date.now() - 60_000);
    const { result } = renderHook(() => useMyPlayers("me"), { wrapper });
    act(() =>
      noteMyPlayers([{ id: "n1", name: "Vikram Shinde" }], "Morning A"),
    );
    await waitFor(() =>
      expect(result.current.map((p) => p.name)).toEqual([
        "Rahul Patil",
        "Vikram Shinde",
      ]),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers the copy as it became while no box was on the screen", async () => {
    const client = new QueryClient();
    const both = {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    };
    keepMyPlayers("me", SERVER, Date.now() - 60_000);
    renderHook(() => useMyPlayers("me"), both).unmount();
    // Sent with the match closed, and refused.
    forgetMyPlayer("u2");
    const { result } = renderHook(() => useMyPlayers("me"), both);
    await waitFor(() => expect(result.current).toEqual(KEPT));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks nothing for a visitor who is not signed in", async () => {
    const { result } = renderHook(() => useMyPlayers(null), { wrapper });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
