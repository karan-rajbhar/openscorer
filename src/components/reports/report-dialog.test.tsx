import { act, fireEvent, render as draw, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendReport, addToReport, setBlocked, auth, refresh, said } = vi.hoisted(() => ({
  sendReport: vi.fn(),
  addToReport: vi.fn(),
  setBlocked: vi.fn(),
  auth: { user: { id: "me" } as { id: string } | null },
  refresh: vi.fn(),
  said: vi.fn(),
}));
vi.mock("~/app/reports/actions", () => ({ sendReport, addToReport }));
vi.mock("~/app/blocked/actions", () => ({ getMyBlocks: async () => ({ data: [], error: null }), setBlocked }));
vi.mock("~/app/follows/actions", () => ({ getMyFollows: vi.fn(), setFollow: vi.fn() }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/players/x" }));
vi.mock("sonner", () => ({ toast: { success: said, error: vi.fn() } }));

import { BlockButton } from "~/components/blocks/block-dialog";
import { BLOCK_DOES } from "~/lib/blocks/words";
import { forgetBlocks, keepBlocks, keptBlocks } from "~/lib/blocks/on-device";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { ADD_A_LINE, LINE_ADDED, REPORT_REASONS, THANK_YOU, reportNumber } from "~/lib/reports/words";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { ReportButton } from "./report-dialog";

const render = (page: ReactNode) => draw(page, { wrapper: QueryProvider });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tap = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const maker = { id: "x", name: "Asha Menon" };

beforeEach(() => {
  localStorage.clear();
  forgetBlocks();
  getQueryClient().clear();
  auth.user = { id: "me" };
  refresh.mockReset();
  said.mockReset();
  sendReport.mockReset().mockResolvedValue({ data: { key: "k", maker }, error: null });
  addToReport.mockReset().mockResolvedValue({ error: null });
  setBlocked.mockReset().mockResolvedValue({ data: ["x"], error: null });
});

describe("Report", () => {
  it("is sent with the tap on a reason, and thanked for", async () => {
    render(<ReportButton kind="team" id="t1" />);
    await tap("Report this team");
    const box = screen.getByRole("dialog");
    for (const words of Object.values(REPORT_REASONS)) expect(within(box).getByRole("button", { name: words })).toBeInTheDocument();
    await tap(REPORT_REASONS.picture);
    expect(sendReport.mock.calls).toEqual([["team", "t1", "picture"]]);
    expect(screen.getByRole("status")).toHaveTextContent(THANK_YOU);
    await tap("Done");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("about a child says whom to call, and a number that a moderator sees too", async () => {
    render(<ReportButton kind="team" id="t1" />);
    await tap("Report this team");
    await tap(REPORT_REASONS.sexual);
    expect(screen.getByRole("dialog")).not.toHaveTextContent(/Report number|112/);
    await tap("Done");
    await tap("Report this team");
    await tap(REPORT_REASONS.child);
    const box = screen.getByRole("dialog");
    expect(screen.getByRole("status")).toHaveTextContent(THANK_YOU);
    expect(box).toHaveTextContent(reportNumber("/teams/t1"));
    expect(box).toHaveTextContent("If a child is in danger now, call 112 or 1098.");
    expect(within(box).getByRole("link", { name: "112" })).toHaveAttribute("href", "tel:112");
    // The rest is as after any other.
    expect(button("Block whoever made this too")).toBeInTheDocument();
  });

  it("takes one line more, which stays in its field while it could not go", async () => {
    render(<ReportButton kind="player" id="x" />);
    await tap("Report this player");
    await tap(REPORT_REASONS.about_me);
    expect(button("Send")).toBeDisabled();
    fireEvent.change(screen.getByLabelText(new RegExp(ADD_A_LINE.replace("?", "\\?"))), { target: { value: "It is my photo" } });
    addToReport.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await tap("Send");
    expect(screen.getByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
    expect(screen.getByDisplayValue("It is my photo")).toBeInTheDocument();
    await tap("Send");
    expect(addToReport).toHaveBeenLastCalledWith("player", "x", "k", "It is my photo");
    expect(screen.getByText(LINE_ADDED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("offers to block whoever made it, with what that does", async () => {
    render(<ReportButton kind="team" id="t1" />);
    await tap("Report this team");
    await tap(REPORT_REASONS.rude);
    await tap("Block whoever made this too");
    expect(screen.getByRole("dialog", { name: "Block Asha Menon?" })).toBeInTheDocument();
    for (const line of BLOCK_DOES) expect(screen.getByText(line)).toBeInTheDocument();
    expect(setBlocked).not.toHaveBeenCalled();
    await tap("Block");
    expect(setBlocked.mock.calls).toEqual([["x", true]]);
    expect(keptBlocks("me")?.ids).toEqual(["x"]);
    // What the server drew has them still.
    expect(refresh).toHaveBeenCalled();
    expect(said).toHaveBeenCalledWith("Asha Menon is blocked");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not offer it when there is nobody to block, or they are blocked", async () => {
    sendReport.mockResolvedValue({ data: { key: null, maker: null }, error: null });
    render(<ReportButton kind="match" id="m1" />);
    await tap("Report this match");
    await tap(REPORT_REASONS.other);
    expect(screen.queryByRole("button", { name: /Block/ })).toBeNull();
    // And no line where there is no report to add it to.
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    await tap("Done");

    keepBlocks("me", ["x"]);
    getQueryClient().clear();
    sendReport.mockResolvedValue({ data: { key: "k", maker }, error: null });
    await tap("Report this match");
    await tap(REPORT_REASONS.other);
    expect(screen.queryByRole("button", { name: /Block/ })).toBeNull();
  });
});

describe("Block, on a player's page", () => {
  it("says what it does first, and is there to take back after it", async () => {
    render(<BlockButton whom={maker} />);
    await tap("Block Asha Menon");
    await tap("Cancel");
    expect(setBlocked).not.toHaveBeenCalled();
    await tap("Block Asha Menon");
    await tap("Block");
    await waitFor(() => expect(button("Unblock Asha Menon")).toBeInTheDocument());
    setBlocked.mockResolvedValue({ data: [], error: null });
    await tap("Unblock Asha Menon");
    expect(setBlocked).toHaveBeenLastCalledWith("x", false);
    await waitFor(() => expect(button("Block Asha Menon")).toBeInTheDocument());
    expect(said).toHaveBeenLastCalledWith("Asha Menon is no longer blocked");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("says why it was not done, and stays", async () => {
    render(<BlockButton whom={maker} />);
    await tap("Block Asha Menon");
    setBlocked.mockRejectedValue(new TypeError("Failed to fetch"));
    await tap("Block");
    expect(screen.getByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(button("Block")).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("leads who is not signed in there first", async () => {
    auth.user = null;
    render(<BlockButton whom={maker} />);
    await tap("Block Asha Menon");
    expect(screen.queryByRole("button", { name: "Block" })).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in to block" })).toHaveAttribute("href", expect.stringContaining("/auth/login"));
  });
});
