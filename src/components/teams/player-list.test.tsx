import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePlayerLink } from "~/app/players/claims";
import { toast } from "sonner";
import { correctPlayerName, setPlayerClaimEmail } from "~/app/teams/actions";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { PlayerList } from "./player-list";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("~/app/players/claims", () => ({ makePlayerLink: vi.fn() }));
vi.mock("~/app/teams/actions", () => ({
  correctPlayerName: vi.fn(),
  removePlayerFromTeam: vi.fn(),
  updatePlayerRole: vi.fn(),
  setPlayerClaimEmail: vi.fn(),
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { user_metadata: { full_name: "Asha K" } } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const players = [
  { id: "tp1", user_id: "p1", user: { id: "p1", full_name: "Ravi Kumar" } },
  { id: "tp2", user_id: "p2", user: { id: "p2", full_name: "Kiran Shah" } },
  { id: "tp3", user_id: "p3", user: { id: "p3", full_name: "Asha Rao" } },
];
const claims = {
  p1: { state: "placeholder" as const },
  p2: { state: "invited" as const, maskedEmail: "k…@gmail.com" },
};

function openMenu(name: string) {
  const trigger = screen.getByRole("button", { name: `Player actions for ${name}` });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
}

describe("PlayerList claims", () => {
  beforeEach(() => vi.clearAllMocks());

  it("marks players without an account, for team admins", () => {
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    expect(screen.getByText("Not on OpenScorer")).toBeInTheDocument();
    expect(
      screen.getByText(/Invite sent to k…@gmail.com, not signed in yet/),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not on OpenScorer")).toHaveLength(1);
  });

  it("invites a player by email and gives the message", async () => {
    vi.mocked(setPlayerClaimEmail).mockResolvedValue({
      error: null,
      maskedEmail: "r…@gmail.com",
      shareEmail: "ravi@gmail.com",
    });
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    openMenu("Ravi Kumar");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Invite by email" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Their Google email"), {
      target: { value: "Ravi@Gmail.com" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and get the message" }),
    );
    await waitFor(() =>
      expect(setPlayerClaimEmail).toHaveBeenCalledWith("t1", "p1", "Ravi@Gmail.com"),
    );
    const message = (await within(dialog).findByLabelText(
      /invite message/i,
    )) as HTMLTextAreaElement;
    expect(message.value).toContain("Asha K added you to Lions on OpenScorer");
    expect(message.value).toContain("/teams/t1?tab=squad&invite=ravi@gmail.com");
    expect(message.value).toContain("using ravi@gmail.com: your matches here become yours.");
    expect(refresh).toHaveBeenCalled();
  });

  it("lets the admin remove a pending invite", async () => {
    vi.mocked(setPlayerClaimEmail).mockResolvedValue({
      error: null,
      maskedEmail: null,
      shareEmail: null,
    });
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    openMenu("Kiran Shah");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Change or remove the email" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Invite sent to k…@gmail.com");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove email" }));
    await waitFor(() =>
      expect(setPlayerClaimEmail).toHaveBeenCalledWith("t1", "p2", null),
    );
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "Email removed.",
    );
  });

  it("shows the refusal when the email belongs to someone else", async () => {
    vi.mocked(setPlayerClaimEmail).mockResolvedValue({
      error: "That email is already on OpenScorer as Asha Rao",
    });
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    openMenu("Ravi Kumar");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Invite by email" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Their Google email"), {
      target: { value: "asha@gmail.com" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and get the message" }),
    );
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "That email is already on OpenScorer as Asha Rao",
    );
    expect(within(dialog).queryByLabelText(/invite message/i)).toBeNull();
  });

  it("says whose another team's player is, and leaves who they are to that team", async () => {
    render(
      <PlayerList
        teamId="t1"
        teamName="Lions"
        players={players}
        claims={claims}
        guests={{ p1: { id: "t9", name: "Sunday Eleven" } }}
        allowEdit
      />,
    );
    expect(screen.getByText("From Sunday Eleven")).toBeInTheDocument();
    expect(screen.queryByText("Not on OpenScorer")).toBeNull();
    openMenu("Ravi Kumar");
    const theirs = await screen.findByRole("menuitem", { name: /^From Sunday Eleven/ });
    expect(theirs).toHaveAttribute("href", "/teams/t9");
    expect(theirs).toHaveTextContent("Only that team can correct the name");
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
      theirs.textContent,
      expect.stringContaining("Remove from squad"),
    ]);
  });

  it("asks about two of nearly one name, but not whether another team's player is somebody else", () => {
    const twice = [...players, { ...players[0]!, id: "again", user_id: "p9", user: { id: "p9", full_name: "Ravi Kumarr", username: null } }] as typeof players;
    const both = { ...claims, p1: { state: "placeholder" as const }, p9: { state: "placeholder" as const } };
    const { rerender } = render(<PlayerList teamId="t1" teamName="Lions" players={twice} claims={both} allowEdit />);
    const asks = () => screen.queryAllByRole("button", { name: /^(Check|Compare|Merge)/ }).length;
    expect(asks()).toBeGreaterThan(0);
    const from = { id: "t9", name: "Sunday Eleven" };
    rerender(<PlayerList teamId="t1" teamName="Lions" players={twice} claims={both} guests={{ p1: from, p9: from }} allowEdit />);
    expect(asks()).toBe(0);
  });

  it("shows no marks to people who cannot manage the team", () => {
    render(<PlayerList teamId="t1" players={players} />);
    expect(screen.queryByText("Not on OpenScorer")).toBeNull();
    expect(screen.queryByText(/not on OpenScorer yet/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Send the link to your group" })).toBeNull();
  });
});

describe("PlayerList: a misspelt name", () => {
  beforeEach(() => vi.clearAllMocks());
  const open = async (name: string) => {
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    openMenu(name);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Correct the name" }));
    const dialog = await screen.findByRole("dialog", { name: "Correct the name" });
    const field = within(dialog).getByLabelText<HTMLInputElement>("Name");
    const save = within(dialog).getByRole("button", { name: "Save the name" });
    return { dialog, field, save, type: (value: string) => fireEvent.change(field, { target: { value } }) };
  };

  it("is there whole to put right, and only sent when it changed", async () => {
    vi.mocked(correctPlayerName).mockResolvedValue({ error: null, name: "Ravi Kumaar" });
    const { field, save, type } = await open("Ravi Kumar");
    expect(field.value).toBe("Ravi Kumar");
    expect(save).toBeDisabled();
    type("Ravi  Kumar ");
    expect(save).toBeDisabled();
    type("Ravi Kumaar 98765 43210");
    fireEvent.click(save);
    // A second tap sends nothing.
    fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(vi.mocked(correctPlayerName).mock.calls).toEqual([["t1", "p1", "Ravi Kumaar"]]);
    expect(toast.success).toHaveBeenCalledWith("Ravi Kumar is now Ravi Kumaar");
  });

  it("stays as typed when there is no answer or a no, and says which", async () => {
    vi.mocked(correctPlayerName).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    // The one invited by email has no account either.
    const { dialog, field, save, type } = await open("Kiran Shah");
    type("Kiran Shaah");
    fireEvent.click(save);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(field.value).toBe("Kiran Shaah");
    vi.mocked(correctPlayerName).mockResolvedValueOnce({ error: "That player is not in this team's squad" });
    fireEvent.click(save);
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("That player is not in this team's squad"));
    type("K");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter at least 2 characters");
    expect(save).toBeDisabled();
  });

  it("is theirs to put right once they have an account", async () => {
    render(
      <PlayerList teamId="t1" teamName="Lions" players={players} claims={claims} allowEdit />,
    );
    openMenu("Asha Rao");
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: "Correct the name" })).toBeNull();
  });
});

describe("PlayerList: getting players onto OpenScorer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getQueryClient().clear();
  });
  const list = () => (
    <QueryProvider>
      <PlayerList teamId="t1" teamName="Mill Owls" players={players} claims={claims} allowEdit />
    </QueryProvider>
  );

  it("offers the player's own link first, then the email, then what may be wrong with them", async () => {
    render(list());
    openMenu("Ravi Kumar");
    await screen.findByRole("menu");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
      "Send their link",
      "Invite by email",
      "Correct the name",
      "Same person as someone else",
      "Remove from squad",
    ]);
  });

  it("makes the link when it is opened, and shows the same one again", async () => {
    vi.mocked(makePlayerLink).mockResolvedValue({
      data: {
        url: "https://site.example/join/abc",
        text: "Ravi Kumar, your 12 matches are on OpenScorer:\nhttps://site.example/join/abc",
        until: "2027-01-22T10:00:00.000Z",
      },
      error: null,
    });
    render(list());
    for (let times = 0; times < 2; times += 1) {
      openMenu("Ravi Kumar");
      fireEvent.click(await screen.findByRole("menuitem", { name: "Send their link" }));
      const dialog = await screen.findByRole("dialog", { name: "Send this to Ravi Kumar" });
      const message = await within(dialog).findByLabelText("Message");
      expect((message as HTMLTextAreaElement).value).toContain("https://site.example/join/abc");
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    // A second one would have ended the first, which may be sent by now.
    expect(makePlayerLink).toHaveBeenCalledTimes(1);
    expect(makePlayerLink).toHaveBeenCalledWith("t1", "p1");
  });

  it("counts who is missing, and has one link for the team's group", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...window.navigator, share });
    try {
      render(list());
      // The one invited by email has no account either.
      expect(screen.getByText("2 of 3 players are not on OpenScorer yet.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Send the link to your group" }));
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect(share.mock.calls[0]![0]).toEqual({
        text: expect.stringContaining(`${window.location.origin}/teams/t1?tab=squad&me=1`),
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("PlayerList rows (P8)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens a player from anywhere on the row but the menu", () => {
    render(<PlayerList teamId="t1" players={[{ ...players[2]!, jersey_number: 7 }]} />);
    const link = screen.getByRole("link", { name: /Asha Rao/ });
    expect(link).toHaveAttribute("href", "/players/p3");
    // The avatar and the shirt number are inside it, not beside it.
    expect(link).toHaveTextContent("AR");
    expect(link).toHaveTextContent("Shirt number #7");
  });

  it("offers the role as a choice with the current one ticked", async () => {
    const { updatePlayerRole } = await import("~/app/teams/actions");
    render(
      <PlayerList
        teamId="t1"
        players={[{ ...players[2]!, role_in_team: "wicket_keeper" }]}
        allowEdit
      />,
    );
    openMenu("Asha Rao");
    const keeper = await screen.findByRole("menuitemradio", { name: "Wicket-keeper" });
    expect(keeper).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("menuitemradio", { name: "Captain" }),
    ).toHaveAttribute("aria-checked", "false");
    // Choosing the current role again changes nothing.
    fireEvent.click(keeper);
    expect(updatePlayerRole).not.toHaveBeenCalled();
  });
});

describe("PlayerList order and marks", () => {
  const squad = [
    { id: "a", user_id: "u1", user: { id: "u1", full_name: "Hitesh" } },
    { id: "b", user_id: "u2", role_in_team: "captain", user: { id: "u2", full_name: "Omkar" } },
    { id: "c", user_id: "u3", role_in_team: "wicket_keeper", user: { id: "u3", full_name: "Sanket" } },
    { id: "d", user_id: "u4", user: { id: "u4", full_name: "Ajay" } },
  ];

  it("lists the captain and keeper first, the rest A to Z", () => {
    render(<PlayerList teamId="t1" players={squad} />);
    // Each row's link reads the avatar's initials, then the name.
    const names = screen
      .getAllByRole("link")
      .map((l) => l.querySelector(".font-medium")?.textContent);
    // Not the squad's stored order (Hitesh, then Ajay).
    expect(names).toEqual(["Omkar (c)", "Sanket (wk)", "Ajay", "Hitesh"]);
  });

  it("says once when most of the squad is not on OpenScorer, and marks the rest", () => {
    const most = { u1: { state: "placeholder" as const }, u2: { state: "placeholder" as const }, u3: { state: "placeholder" as const } };
    render(<PlayerList teamId="t1" players={squad} claims={most} allowEdit />);
    expect(screen.getByText(/3 of 4 players are not on OpenScorer yet/)).toBeInTheDocument();
    expect(screen.queryByText("Not on OpenScorer")).toBeNull();
    expect(screen.getAllByText("On OpenScorer")).toHaveLength(1);
  });
});

describe("PlayerList possible duplicates", () => {
  const squad = [
    { id: "a", user_id: "u1", user: { id: "u1", full_name: "Sanket" } },
    { id: "b", user_id: "u2", user: { id: "u2", full_name: "Sa" } },
    { id: "c", user_id: "u3", user: { id: "u3", full_name: "Hitesh" } },
  ];
  const claims = { u2: { state: "placeholder" as const } };
  beforeEach(() => window.localStorage.clear());

  it("lists a player added by name who may be someone in the squad, for admins", () => {
    render(<PlayerList teamId="t1" players={squad} claims={claims} allowEdit />);
    expect(screen.getByRole("heading", { name: "Possible duplicates" })).toBeInTheDocument();
    expect(screen.getByText("Sa and Sanket")).toBeInTheDocument();
  });

  it("forgets a pair marked not the same, on this device", () => {
    const { unmount } = render(
      <PlayerList teamId="t1" players={squad} claims={claims} allowEdit />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Not the same" }));
    expect(screen.queryByText("Sa and Sanket")).toBeNull();
    unmount();
    render(<PlayerList teamId="t1" players={squad} claims={claims} allowEdit />);
    expect(screen.queryByText("Sa and Sanket")).toBeNull();
  });

  it("shows nothing to people who cannot manage the team", () => {
    render(<PlayerList teamId="t1" players={squad} />);
    expect(screen.queryByText("Possible duplicates")).toBeNull();
  });
});

