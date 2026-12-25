import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { abandonMatch } from "~/app/matches/mutations";
import type { Match } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { makeMatch } from "~/test/factories";
import { MatchMoreMenu } from "./match-more-menu";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/matches/m1",
}));
vi.mock("~/app/matches/mutations", () => ({ abandonMatch: vi.fn(), deleteMatch: vi.fn() }));
vi.mock("~/app/matches/reschedule", () => ({ rescheduleMatch: vi.fn() }));
vi.mock("~/app/matches/club", () => ({ setMatchClub: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
let isAdmin = true;
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchAdminQuery: () => ({ data: isAdmin }),
  useCanDeleteMatchQuery: () => ({ data: false }),
  useMatchClubChoices: () => ({ choosable: [], offer: false }),
  useCanProduceOverlayQuery: () => ({ data: false }),
}));

const match = makeMatch({
  status: "scheduled",
  team1: { id: "t1", name: "Lions", short_name: "LIO" },
  team2: { id: "t2", name: "Falcons", short_name: "FAL" },
  tournament_id: "T",
  tournament: { id: "T", name: "Harbour League", tournament_format: "league" },
});
const NAME = "A side did not turn up";
const openMenu = async (its: Match = match) => {
  render(<MatchMoreMenu match={its} dlsMatch={its} />);
  fireEvent.pointerDown(screen.getByRole("button", { name: "More match actions" }), { button: 0, ctrlKey: false });
  await screen.findByRole("menuitem", { name: "Stream this match" });
  return screen.queryByRole("menuitem", { name: NAME });
};
const openDialog = async () => {
  fireEvent.click((await openMenu())!);
  return screen.findByRole("dialog", { name: NAME });
};
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  isAdmin = true;
});

describe("a side that did not turn up, on the site", () => {
  it("is said from the match's own menu, by a scorer, until the match begins", async () => {
    expect(await openMenu()).toBeInTheDocument();
  });

  it.each([
    ["a viewer", false, "scheduled"],
    ["a match in play", true, "live"],
    ["a match that is over", true, "completed"],
  ])("is not offered to %s", async (_, admin, status) => {
    isAdmin = admin;
    expect(await openMenu({ ...match, status })).toBeNull();
  });

  it("asks which, then names the winner on the button and says that it stands", async () => {
    vi.mocked(abandonMatch).mockResolvedValue({ success: true, error: null });
    const dialog = await openDialog();
    expect(button("Choose a side")).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Lions" }));
    expect(dialog).toHaveTextContent("Falcons win without playing. They get 2 points. This cannot be taken back.");
    expect(abandonMatch).not.toHaveBeenCalled();
    fireEvent.click(button("Falcons win"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(vi.mocked(abandonMatch).mock.calls).toEqual([["m1", { reason: NAME, resultType: "win", winningTeamId: "t2", beforeStart: true }]]);
    expect(toast.success).toHaveBeenCalledWith("Falcons win: Lions did not turn up");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the choice when the answer is lost, and is done when it is sent again", async () => {
    vi.mocked(abandonMatch).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({ success: true, error: null });
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Both" }));
    fireEvent.click(button("End the match"));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    // The words come a moment before the button is free again.
    await waitFor(() => expect(button("End the match")).toBeEnabled());
    fireEvent.click(button("End the match"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("The match is over: neither side turned up");
  });

  it("says so when somebody began to score it meanwhile", async () => {
    vi.mocked(abandonMatch).mockResolvedValue({ success: false, error: "This match has begun" });
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Falcons" }));
    fireEvent.click(button("Lions win"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This match has begun");
    expect(toast.success).not.toHaveBeenCalled();
  });
});
