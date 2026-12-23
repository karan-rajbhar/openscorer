import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The action sends the browser on to what it made: its answer never comes. */
const made = vi.hoisted(() => vi.fn(async () => Promise.reject(new Error("NEXT_REDIRECT"))));
vi.mock("server-only", () => ({}));
vi.mock("./clubs/actions", () => ({ createClub: made }));
vi.mock("./teams/actions", () => ({ createTeam: made }));
vi.mock("./tournaments/actions", () => ({ createTournament: made }));
vi.mock("next/navigation", () => ({
  unstable_rethrow: vi.fn(),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" }, loading: false }) }));
vi.mock("~/lib/firebase/client", () => ({ createClient: vi.fn() }));

import CreateClub from "./clubs/create/page";
import CreateTeam from "./teams/create/page";
import CreateTournament from "./tournaments/create/page";

/** What the forms read, each for some minutes. */
const KEPT = [["userManagedClubs", "me", ""], ["matchWizardData", "me"], ["matchWizardScope", { clubId: "c" }]];
let queries: QueryClient;

describe.each<[string, ComponentType, RegExp]>([
  ["club", CreateClub, /club name/i],
  ["team", CreateTeam, /team name/i],
  ["tournament", CreateTournament, /^name|tournament name/i],
])("a new %s", (_, Page, name) => {
  beforeEach(() => {
    made.mockClear();
    queries = new QueryClient();
    for (const key of KEPT) queries.setQueryData(key, []);
  });

  it("is offered in the next form at once, not only minutes later", async () => {
    const { container } = render(<QueryClientProvider client={queries}><Page /></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText(name), { target: { value: "Mill Lane" } });
    expect(KEPT.map((key) => queries.getQueryState(key)?.isInvalidated)).toEqual([false, false, false]);
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(made).toHaveBeenCalled());
    await waitFor(() => expect(KEPT.map((key) => queries.getQueryState(key)?.isInvalidated)).toEqual([true, true, true]));
  });
});
