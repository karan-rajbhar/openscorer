import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/search" }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";
import SearchPage from "./page";

it("says how a match ended, and who goes through where nobody won", async () => {
  const title = "Bay Crows vs Mill Owls";
  const side = (id: string, name: string) => ({ id, name, short_name: null, logo_url: null });
  const match = (id: string, more: object) => ({
    id,
    title,
    venue: null,
    scheduled_at: null,
    team1_id: "a",
    team2_id: "b",
    team1_snapshot: side("a", "Bay Crows"),
    team2_snapshot: side("b", "Mill Owls"),
    ...searchFieldsOf("matches", { title }),
    ...more,
  });
  state.client = serverClientFor({
    ds: new MemoryDataSource({
      matches: [
        match("tied", { status: "completed", result_description: "Match tied", through: { team_ids: ["b"], cup: false } }),
        match("won", { status: "completed", result_description: "Bay Crows won by 16 runs", winning_team_id: "a" }),
        match("on", { status: "live", result_description: null }),
        match("given", { status: "abandoned", result_type: "win", result_description: "Match awarded to Bay Crows: A side did not turn up", winning_team_id: "a" }),
      ],
      clubs: [],
      teams: [],
      tournaments: [],
      users: [],
    }),
    db: null,
    getUser: async () => null,
  });
  render(await SearchPage({ searchParams: Promise.resolve({ q: "crows" }) }));
  const rows = screen.getAllByRole("link", { name: /Bay Crows vs Mill Owls/ });
  const text = (id: string) => rows.find((r) => r.getAttribute("href") === `/matches/${id}`)?.textContent;
  expect(text("tied")).toContain("Match tied. Mill Owls go through");
  expect(text("won")).toContain("Bay Crows won by 16 runs");
  expect(text("on")).toContain("Date to be confirmed");
  expect(text("given")).toContain("Awarded");
});
