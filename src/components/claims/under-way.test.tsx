import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { halfWay, rememberClaims, rememberedClaims, rememberHalfWay } from "~/lib/claims/on-device";
import type { Answer, MyClaim } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { myClaim, toAnswer } from "./examples";
import {
  doing,
  giveAnswer,
  goOnWithAnswers,
  moveMine,
  noteTold,
  sayItsMe,
  takeBack,
  takeLink,
  useAnswered,
  useDoing,
  useMyClaims,
} from "./under-way";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  answerClaim: vi.fn(),
  claimPlayer: vi.fn(),
  claimsToAnswer: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
  takePlayerLink: vi.fn(),
  withdrawClaim: vi.fn(),
}));

const ok = <T,>(data: T): Answer<T> => ({ data, error: null });
const no = (error: string) => ({ data: null, error }) as const;

/** What a page would show of it. */
function Shown({ uid }: { uid: string }) {
  const mine = useMyClaims(uid);
  const saying = useDoing(doing.say(uid, "p1"));
  const moving = useDoing(doing.move(uid, "c1"));
  const [answered] = useAnswered(uid);
  return (
    <div>
      <p data-testid="mine">
        {mine.map((c) => `${c.id} ${c.state} ${c.moved}`).join(", ") || "none"}
      </p>
      <p data-testid="saying">{saying.error ?? String(saying.busy)}</p>
      <p data-testid="moving">{moving.error ?? String(moving.busy)}</p>
      <p data-testid="answered">
        {answered ? `${answered.state} ${answered.moved}` : "not yet"}
      </p>
    </div>
  );
}

const wrap = (children: ReactNode) => <QueryProvider>{children}</QueryProvider>;
const text = (id: string) => screen.getByTestId(id).textContent;

/** Another account in each test: what is under way outlives a page. */
let n = 0;
let uid = "";

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  uid = `user${++n}`;
});

describe("'That's me'", () => {
  it("is sent once, however often it is tapped", async () => {
    let answer: (a: Answer<MyClaim>) => void = () => {};
    vi.mocked(actions.claimPlayer).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(wrap(<Shown uid={uid} />));
    let first: Promise<MyClaim | null>;
    act(() => {
      first = sayItsMe(uid, "p1");
      void sayItsMe(uid, "p1");
    });
    expect(text("saying")).toBe("true");
    await act(async () => {
      answer(ok(myClaim()));
      await first;
    });
    expect(actions.claimPlayer).toHaveBeenCalledTimes(1);
    expect(text("saying")).toBe("false");
    await waitFor(() => expect(text("mine")).toBe("c1 asked 0"));
  });

  it("says in words what the server refused, and that a call got lost", async () => {
    render(wrap(<Shown uid={uid} />));
    vi.mocked(actions.claimPlayer).mockResolvedValueOnce(no("You both played in one match."));
    await act(async () => void (await sayItsMe(uid, "p1")));
    expect(text("saying")).toBe("You both played in one match.");
    vi.mocked(actions.claimPlayer).mockRejectedValueOnce(new Error("Failed to fetch"));
    await act(async () => void (await sayItsMe(uid, "p1")));
    expect(text("saying")).toBe(NETWORK_ERROR_MESSAGE);
    expect(rememberedClaims(uid)).toEqual([]);
  });

  it("goes on moving until all is theirs, and stops where it fails", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim({ state: "moving" })));
    vi.mocked(actions.moveClaim)
      .mockResolvedValueOnce(ok(myClaim({ state: "moving", moved: 5 })))
      .mockRejectedValueOnce(new Error("Failed to fetch"));
    render(wrap(<Shown uid={uid} />));
    await act(async () => void (await sayItsMe(uid, "p1")));
    expect(text("moving")).toBe(NETWORK_ERROR_MESSAGE);
    await waitFor(() => expect(text("mine")).toBe("c1 moving 5"));
    // Remembered, so that it goes on another day too.
    expect(rememberedClaims(uid)).toEqual([{ id: "c1", askedAt: myClaim().askedAt }]);

    vi.mocked(actions.moveClaim).mockResolvedValue(ok(myClaim({ state: "done", moved: 12 })));
    await act(async () => void (await moveMine(uid, "c1")));
    await waitFor(() => expect(text("mine")).toBe("c1 done 12"));
    expect(actions.moveClaim).toHaveBeenCalledTimes(3);
  });

  it("does not go on for ever where nothing moves", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(actions.moveClaim).mockResolvedValue(ok(myClaim({ state: "moving", moved: 5 })));
      const moving = moveMine(uid, "c1");
      await vi.runAllTimersAsync();
      expect(await moving).toBeNull();
      expect(actions.moveClaim).toHaveBeenCalledTimes(6);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("what costs a read", () => {
  it("asks for one's own only where this device remembers an open one", async () => {
    vi.mocked(actions.myClaims).mockResolvedValue(ok([myClaim()]));
    const { unmount } = render(wrap(<Shown uid={uid} />));
    await act(async () => {});
    expect(actions.myClaims).not.toHaveBeenCalled();
    unmount();

    rememberClaims(uid, [{ id: "c1", askedAt: myClaim().askedAt }]);
    render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(text("mine")).toBe("c1 asked 0"));
    expect(actions.myClaims).toHaveBeenCalledTimes(1);
  });

  it("no longer asks once they were told how it ended", async () => {
    rememberClaims(uid, [{ id: "c1", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([myClaim({ state: "refused" })]));
    const { unmount } = render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(text("mine")).toBe("c1 refused 0"));
    noteTold(uid, ["c1"]);
    unmount();
    getQueryClient().clear();
    render(wrap(<Shown uid={uid} />));
    await act(async () => {});
    expect(actions.myClaims).toHaveBeenCalledTimes(1);
  });

  it("asks again about one that was asked anew after a no", async () => {
    rememberClaims(uid, [{ id: "c1", askedAt: "2026-12-01T10:00:00.000Z", told: 1 }]);
    // By their own link, while their team plays.
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim({ state: "waits" })));
    await takeLink(uid, "p1", "a-link");
    expect(rememberedClaims(uid)).toEqual([{ id: "c1", askedAt: myClaim().askedAt }]);
  });

  it("says a no once, also where the server lists it for longer", async () => {
    const told = { id: "c1", askedAt: myClaim().askedAt, told: 1 };
    rememberClaims(uid, [told, { id: "c2", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([myClaim({ state: "refused" }), myClaim({ id: "c2" })]));
    render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(text("mine")).toContain("c2 asked"));
    expect(rememberedClaims(uid)[0]).toEqual(told);
  });

  it("forgets one that is not there any more", async () => {
    rememberClaims(uid, [{ id: "c0", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([]));
    render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(rememberedClaims(uid)).toEqual([]));
  });
});

describe("coming back to it later", () => {
  it("goes on with what was moving, and reads the page again when it is done", async () => {
    rememberClaims(uid, [{ id: "c1", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([myClaim({ state: "moving", moved: 5 })]));
    vi.mocked(actions.moveClaim).mockResolvedValue(ok(myClaim({ state: "done", moved: 12 })));
    render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(text("mine")).toBe("c1 done 12"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it("asks once whether the match they were in is over", async () => {
    const waits = myClaim({ id: `w${uid}`, state: "waits" });
    rememberClaims(uid, [{ id: waits.id, askedAt: waits.askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([waits]));
    vi.mocked(actions.moveClaim).mockResolvedValue(ok(waits));
    const { unmount } = render(wrap(<Shown uid={uid} />));
    await waitFor(() => expect(actions.moveClaim).toHaveBeenCalledTimes(1));
    unmount();
    render(wrap(<Shown uid={uid} />));
    await act(async () => {});
    expect(actions.moveClaim).toHaveBeenCalledTimes(1);
  });
});

describe("taking it back", () => {
  it("puts an end to it, here and on the device", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim()));
    vi.mocked(actions.withdrawClaim).mockResolvedValue(ok(null));
    render(wrap(<Shown uid={uid} />));
    await act(async () => void (await sayItsMe(uid, "p1")));
    await act(async () => takeBack(uid, "c1"));
    await waitFor(() => expect(text("mine")).toBe("none"));
    expect(rememberedClaims(uid)).toEqual([]);
  });

  it("asks how it stands when that is not possible any more", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim()));
    vi.mocked(actions.withdrawClaim).mockResolvedValue(no("Ravi has said yes already."));
    vi.mocked(actions.myClaims).mockResolvedValue(ok([myClaim({ state: "done", moved: 12 })]));
    const { rerender } = render(wrap(<Shown uid={uid} />));
    await act(async () => void (await sayItsMe(uid, "p1")));
    rerender(wrap(<Shown uid={uid} />));
    await act(async () => takeBack(uid, "c1"));
    await waitFor(() => expect(text("mine")).toBe("c1 done 12"));
  });
});

describe("a yes", () => {
  // What was answered outlives a page: each test has a question of its own.
  const question = () => ({ ...toAnswer, id: `c${uid}` });

  it("moves the matches as well, with how many so far", async () => {
    vi.mocked(actions.answerClaim).mockResolvedValue(ok({ state: "moving" as const }));
    vi.mocked(actions.moveClaim)
      .mockResolvedValueOnce(ok(myClaim({ state: "moving", moved: 5 })))
      .mockRejectedValueOnce(new Error("Failed to fetch"));
    render(wrap(<Shown uid={uid} />));
    await act(async () => void (await giveAnswer(uid, question(), true)));
    expect(text("answered")).toBe("moving 5");
    // Theirs, not the claimer's own.
    expect(text("mine")).toBe("none");
    // Closed now, it is known on the next visit.
    expect(halfWay(uid)).toEqual([{ claim: question(), moved: 5 }]);
  });

  it("goes on with one that was left half way, once", async () => {
    rememberHalfWay(uid, [{ claim: question(), moved: 5 }]);
    let next: (a: Answer<MyClaim>) => void = () => {};
    vi.mocked(actions.moveClaim).mockReturnValue(
      new Promise((resolve) => {
        next = resolve;
      }),
    );
    const onDone = vi.fn();
    render(wrap(<Shown uid={uid} />));
    act(() => {
      goOnWithAnswers(uid, onDone);
      goOnWithAnswers(uid, onDone);
    });
    expect(text("answered")).toBe("moving 5");
    await act(async () => next(ok(myClaim({ state: "done", moved: 12 }))));
    expect(text("answered")).toBe("done 12");
    expect(actions.moveClaim).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(halfWay(uid)).toEqual([]);
  });

  it("is not said at every visit when it cannot be finished from here", async () => {
    rememberHalfWay(uid, [{ claim: question(), moved: 5 }]);
    vi.mocked(actions.moveClaim).mockResolvedValue(no("Only someone who runs the team can do that."));
    goOnWithAnswers(uid, vi.fn());
    await waitFor(() => expect(halfWay(uid)).toEqual([]));
  });

  it("is kept for the next visit when the network was away", async () => {
    rememberHalfWay(uid, [{ claim: question(), moved: 5 }]);
    vi.mocked(actions.moveClaim).mockRejectedValue(new Error("Failed to fetch"));
    goOnWithAnswers(uid, vi.fn());
    await act(async () => {});
    expect(halfWay(uid)).toHaveLength(1);
  });

  it.each([
    // The one answered keeps its place in the list.
    ["waits", [0, 2]],
    ["done", [0, 2]],
    // Another team has still to answer, or was first with a no.
    ["asked", [0, 1, 2]],
    ["refused", [0, 1, 2]],
  ] as const)("that is %s leaves who else asks", async (state, left) => {
    const asks = [question(), { ...question(), id: "c-same" }, { ...question(), id: "c-other", player: { ...toAnswer.player, id: "p9" } }];
    const lists = [null, "t1"].map((team) => ["claims-to-answer", uid, team]);
    for (const key of lists) getQueryClient().setQueryData(key, asks);
    vi.mocked(actions.answerClaim).mockResolvedValue(ok({ state }));
    await giveAnswer(uid, asks[0]!, true);
    for (const key of lists) expect(getQueryClient().getQueryData(key)).toEqual(left.map((i) => asks[i]));
  });

  it("is not shown to the next account on the device", async () => {
    vi.mocked(actions.answerClaim).mockResolvedValue(ok({ state: "done" as const }));
    await giveAnswer(uid, question(), true);
    render(wrap(<Shown uid="somebody-else" />));
    expect(text("answered")).toBe("not yet");
  });
});
