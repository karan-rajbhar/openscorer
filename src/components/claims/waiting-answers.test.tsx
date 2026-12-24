import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { rememberHalfWay, runsTeam } from "~/lib/claims/on-device";
import type { Answer, ClaimState, ClaimToAnswer, MyClaim } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { juniors, myClaim, owls, toAnswer } from "./examples";
import { WaitingAnswers } from "./waiting-answers";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  answerClaim: vi.fn(),
  claimsToAnswer: vi.fn(),
  moveClaim: vi.fn(),
}));

const ok = <T,>(data: T): Answer<T> => ({ data, error: null });
const button = (name: string) => screen.getByRole("button", { name });

let n = 0;
let uid = "";
/** What was answered outlives a page: each test has a question of its own. */
let question: ClaimToAnswer;

const page = (props: { teamId?: string; enabled?: boolean } = {}) =>
  render(
    <QueryProvider>
      <WaitingAnswers uid={uid} {...props} />
    </QueryProvider>,
  );

const answers = (state: ClaimState) => vi.mocked(actions.answerClaim).mockResolvedValue(ok({ state }));

/** The answer, and once more when asked whether they are sure. */
async function say(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
}
const yes = () => say("Yes, it is");

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  uid = `user${++n}`;
  question = { ...toAnswer, id: `c${n}` };
  vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([question]));
});

describe("whether to ask at all", () => {
  it("asks nothing for who runs no team", async () => {
    const { container } = page({ enabled: false });
    await act(async () => {});
    expect(actions.claimsToAnswer).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
    expect(runsTeam(uid)).toBe(false);
  });

  it("shows nothing where nothing waits, and Home knows from then on that they run a team", async () => {
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([]));
    const { container } = page({ teamId: "t1" });
    await waitFor(() => expect(actions.claimsToAnswer).toHaveBeenCalledWith("t1"));
    expect(container).toBeEmptyDOMElement();
    expect(runsTeam(uid)).toBe(true);
  });

  it("is kept for minutes: Home opened again asks nothing", async () => {
    const { unmount } = page();
    await screen.findByText("Waiting for your answer");
    unmount();
    page();
    await screen.findByText("Waiting for your answer");
    expect(actions.claimsToAnswer).toHaveBeenCalledTimes(1);
  });

  it("is asked again when they are back: on the team's page always, on Home after some minutes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const back = (minutes: number) =>
      act(async () => {
        focusManager.setFocused(false);
        await vi.advanceTimersByTimeAsync(minutes * 60_000);
        focusManager.setFocused(true);
        await vi.advanceTimersByTimeAsync(100);
      });
    const asked = () => vi.mocked(actions.claimsToAnswer).mock.calls.length;
    try {
      vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([]));
      const team = page({ teamId: "t1" });
      await waitFor(() => expect(asked()).toBe(1));
      // They send the link to the group from here.
      vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([question]));
      await back(1);
      expect(screen.getByText("Waiting for your answer")).toBeInTheDocument();
      expect(asked()).toBe(2);
      team.unmount();

      page();
      await waitFor(() => expect(asked()).toBe(3));
      await back(1);
      expect(asked()).toBe(3);
      await back(5);
      expect(asked()).toBe(4);
    } finally {
      vi.useRealTimers();
      focusManager.setFocused(undefined);
    }
  });

  it("says on the team's page when it could not be loaded; Home has other things", async () => {
    vi.mocked(actions.claimsToAnswer).mockResolvedValue({ data: null, error: "Try again." });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { unmount } = page({ teamId: "t1" });
      // (A read that nobody asked for is tried twice.)
      await vi.advanceTimersByTimeAsync(5000);
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not load who waits for your answer");
      vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([question]));
      fireEvent.click(button("Try again"));
      expect(await screen.findByText("Waiting for your answer")).toBeInTheDocument();
      unmount();

      vi.mocked(actions.claimsToAnswer).mockResolvedValue({ data: null, error: "Try again." });
      const home = page();
      await vi.advanceTimersByTimeAsync(5000);
      expect(home.container).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the question", () => {
  it("says who asks, what the player did, and for which teams they answer", async () => {
    question = {
      ...question,
      player: { ...question.player, teams: [juniors, owls], moreTeams: 2 },
    };
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([question]));
    page({ teamId: "t1" });
    expect(await screen.findByRole("heading", { name: "Is Nils Holm your nils?", level: 4 })).toBeInTheDocument();
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("nils: Lakeside Juniors · 12 matches, 154 runs, 6 wickets");
    expect(row).toHaveTextContent("Nils Holm (@nilsholm): no matches yet");
    expect(within(row).getByRole("link", { name: "Nils Holm" })).toHaveAttribute("href", "/players/u1");
  });

  it("says who said no before, until it is answered once more", async () => {
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(
      ok([{ ...question, saidNo: { by: null } }, { ...question, id: `${question.id}b`, saidNo: { by: "Asha More" } }]),
    );
    answers("refused");
    page();
    expect(await screen.findByText("You said no before.")).toBeInTheDocument();
    expect(screen.getByText("Asha More said no before.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "No, someone else" })[0]!);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "No, someone else" }));
    expect(await screen.findByText("You said nils is someone else.")).toBeInTheDocument();
    expect(screen.queryByText("You said no before.")).toBeNull();
  });

  it("takes a second look before a yes, as it cannot be undone", async () => {
    answers("done");
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Yes, it is" }));
    const dialog = await screen.findByRole("dialog", { name: "Is Nils Holm your nils?" });
    expect(dialog).toHaveTextContent("12 matches, 154 runs and 6 wickets of nils become Nils Holm's. This cannot be undone.");
    expect(actions.answerClaim).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.answerClaim).not.toHaveBeenCalled();

    await yes();
    expect(await screen.findByText("nils is Nils Holm now.")).toBeInTheDocument();
    expect(actions.answerClaim).toHaveBeenCalledWith(question.id, true);
    // The squad behind it has the real one now.
    expect(router.refresh).toHaveBeenCalled();
  });

  it("takes one before a no as well: they cannot ask again", async () => {
    answers("refused");
    page();
    fireEvent.click(await screen.findByRole("button", { name: "No, someone else" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Nils Holm is told that nils is someone else, and cannot ask again.",
    );
    fireEvent.click(button("Not now"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.answerClaim).not.toHaveBeenCalled();

    await say("No, someone else");
    expect(await screen.findByText("You said nils is someone else.")).toBeInTheDocument();
    expect(actions.answerClaim).toHaveBeenCalledWith(question.id, false);
    expect(screen.queryByRole("button", { name: "Yes, it is" })).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["asked", "You said yes. nils is in other teams too, and they have to say yes as well."],
    ["waits", "Lakeside Juniors is playing now. It all goes to Nils Holm once that match is over."],
    ["refused", "This is no longer open."],
  ] as const)("a yes that is %s says what happens next", async (state, words) => {
    answers(state);
    page();
    await yes();
    expect(await screen.findByText(words)).toBeInTheDocument();
  });

  it("shows how far the matches are, and goes on after it stopped", async () => {
    answers("moving");
    let next: (a: Answer<MyClaim>) => void = () => {};
    vi.mocked(actions.moveClaim)
      .mockResolvedValueOnce(ok(myClaim({ state: "moving", moved: 5 })))
      .mockReturnValueOnce(new Promise((_, reject) => (next = () => reject(new Error("Failed to fetch")))));
    page();
    await yes();
    expect(await screen.findByText("The matches of nils are going to Nils Holm. 5 of 12 so far.")).toBeInTheDocument();
    await act(async () => next(ok(myClaim())));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    vi.mocked(actions.moveClaim).mockResolvedValue(ok(myClaim({ state: "done", moved: 12 })));
    fireEvent.click(button("Try again"));
    expect(await screen.findByText("nils is Nils Holm now.")).toBeInTheDocument();
  });

  it("stays open when the answer did not get through", async () => {
    vi.mocked(actions.answerClaim).mockRejectedValue(new Error("Failed to fetch"));
    page();
    await yes();
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(button("Yes, it is")).toBeEnabled();
    expect(button("No, someone else")).toBeEnabled();
  });
});

describe("many at once", () => {
  it("shows three, the next one after an answer, and all of them when asked to", async () => {
    answers("done");
    const five = [1, 2, 3, 4, 5].map((i) => ({
      ...question,
      id: `c${n}-${i}`,
      who: { ...question.who, name: `Nils ${i}` },
      player: { ...question.player, id: `p${i}` },
    }));
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok(five));
    page();
    await screen.findByText("Is Nils 1 your nils?");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(screen.getAllByRole("button", { name: "Yes, it is" })[0]!);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Yes, it is" }));
    expect(await screen.findByText("nils is Nils 1 now.")).toBeInTheDocument();
    expect(screen.getByText("Is Nils 4 your nils?")).toBeInTheDocument();
    expect(screen.queryByText("Is Nils 5 your nils?")).toBeNull();

    fireEvent.click(button("Show 1 more"));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
  });
});

describe("once it is answered", () => {
  it("waits no longer: what came of it stands under a heading of its own", async () => {
    answers("done");
    const other = { ...question, id: `c${n}b`, who: { ...question.who, name: "Asha More" }, player: { ...question.player, id: "p2" } };
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([question, other]));
    page();
    const part = (name: string) => within(screen.getByRole("region", { name }));
    const sayYes = async () => {
      fireEvent.click(part("Waiting for your answer").getAllByRole("button", { name: "Yes, it is" })[0]!);
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Yes, it is" }));
    };
    await screen.findByText("Is Nils Holm your nils?");
    await sayYes();
    await screen.findByText("nils is Nils Holm now.");
    expect(part("Answered").getByText("nils is Nils Holm now.")).toBeInTheDocument();
    expect(part("Waiting for your answer").getAllByRole("listitem")).toHaveLength(1);

    await sayYes();
    await screen.findByText("nils is Asha More now.");
    expect(part("Answered").getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText("Waiting for your answer")).toBeNull();
  });
});

describe("later", () => {
  it("what was answered is not shown on the next page, from what is still kept", async () => {
    answers("done");
    const { unmount } = page();
    await yes();
    await screen.findByText("nils is Nils Holm now.");
    unmount();
    const { container } = page();
    await act(async () => {});
    expect(actions.claimsToAnswer).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("is asked again when they took it back and said it once more", async () => {
    answers("asked");
    const { unmount } = page();
    await yes();
    await screen.findByText(/^You said yes\./);
    unmount();
    getQueryClient().clear();
    // The same two, so the same id.
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([{ ...question, askedAt: "2026-12-21T10:00:00.000Z" }]));
    page();
    expect(await screen.findByRole("button", { name: "Yes, it is" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("goes on with what was left half way, on the pages of its teams", async () => {
    vi.mocked(actions.claimsToAnswer).mockResolvedValue(ok([]));
    rememberHalfWay(uid, [{ claim: question, moved: 5 }]);
    let next: (a: Answer<MyClaim>) => void = () => {};
    vi.mocked(actions.moveClaim).mockReturnValue(new Promise((resolve) => (next = resolve)));
    const other = page({ teamId: "t2" });
    await waitFor(() => expect(actions.moveClaim).toHaveBeenCalledWith(question.id));
    expect(other.container).toBeEmptyDOMElement();
    other.unmount();

    page({ teamId: "t1" });
    expect(await screen.findByText("The matches of nils are going to Nils Holm. 5 of 12 so far.")).toBeInTheDocument();
    await act(async () => next(ok(myClaim({ state: "done", moved: 12 }))));
    expect(await screen.findByText("nils is Nils Holm now.")).toBeInTheDocument();
    expect(actions.moveClaim).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalled();
  });
});
