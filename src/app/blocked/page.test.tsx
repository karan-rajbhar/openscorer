import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { state, refresh, told } = vi.hoisted(() => ({
  state: { ds: null as unknown, me: null as string | null },
  refresh: vi.fn(),
  told: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`on to ${to}`);
  },
  useRouter: () => ({ refresh, back: vi.fn() }),
  usePathname: () => "/blocked",
}));
vi.mock("sonner", () => ({ toast: told }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: state.me ? { id: state.me } : null }) }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null),
      }),
  };
});

import { readBlocks, setBlock } from "~/lib/blocks/store";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import BlockedPage from "./page";

let ds: MemoryDataSource;
const open = async () => render(await BlockedPage(), { wrapper: QueryProvider });

beforeEach(async () => {
  localStorage.clear();
  getQueryClient().clear();
  refresh.mockReset();
  told.success.mockReset();
  state.me = "me";
  ds = new MemoryDataSource({
    users: [
      { id: "me", full_name: "Mira Das" },
      { id: "x", full_name: "Asha Menon", username: "asha_menon" },
      { id: "y", full_name: "Noel Dias", username: null },
    ],
  });
  state.ds = ds;
  await setBlock(ds, "me", "x", true);
  await setBlock(ds, "me", "y", true);
});

describe("people you blocked, on the website", () => {
  it("lists them, the last one first, each to unblock", async () => {
    await open();
    expect(screen.getAllByRole("link", { name: /Asha|Noel/ }).map((a) => a.textContent)).toEqual(["Noel Dias", "Asha Menon"]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Unblock Asha Menon" })));
    expect(await readBlocks(ds, "me")).toEqual(["y"]);
    expect(told.success).toHaveBeenCalledWith("Asha Menon is no longer blocked");
    // The list is read again.
    expect(refresh).toHaveBeenCalled();
  });

  it("says that there is nobody, and where to do it", async () => {
    await setBlock(ds, "me", "x", false);
    await setBlock(ds, "me", "y", false);
    await open();
    expect(screen.getByText("You blocked nobody")).toBeInTheDocument();
  });

  it("does not take a failure for nobody", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(ds, "getByIds").mockRejectedValue(new Error("unavailable"));
    await open();
    expect(screen.getByText("Could not load whom you blocked")).toBeInTheDocument();
  });

  it("leads who is not signed in there first", async () => {
    state.me = null;
    await expect(BlockedPage()).rejects.toThrow("on to /auth/login?redirect=/blocked&again=1");
  });
});
