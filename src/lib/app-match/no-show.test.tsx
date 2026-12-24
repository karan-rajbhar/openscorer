// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { makeMatch } from "~/test/factories";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `rain-sheet.test.tsx`: the app's sheet needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");

const abandonMatch = vi.fn();
const invalidateQueries = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
Object.assign(parts, { abandonMatch, toast, useQueryClient: () => ({ invalidateQueries }) });

const APP = "../../../mobile";
for (const file of [`${APP}/node_modules/react-native`, "@/bridge/haptics", "@/bridge/toast", "@/ui/button", "@/ui/choices", "@/ui/text", "@tanstack/react-query", "~/app/matches/mutations"]) vi.doMock(file, () => parts);
for (const name of ["react", "zustand/esm/index.mjs"]) vi.doMock(`${APP}/node_modules/${name}`, () => vi.importActual(name.split("/")[0]!));
const { NoShow } = (await import("../../../mobile/src/matches/no-show" as string)) as { NoShow: ComponentType<{ match: Match }> };
const { openMore, useMatchSheet } = (await import("../../../mobile/src/matches/match-sheet-store" as string)) as { openMore: (match: Match) => void; useMatchSheet: { getState: () => { open: boolean; busy: boolean } } };

const match = makeMatch({
  status: "scheduled",
  team1: { id: "t1", name: "Lions", short_name: "LIO" }, team2: { id: "t2", name: "Falcons", short_name: "FAL" },
  tournament_id: "T", tournament: { id: "T", name: "Harbour League", tournament_format: "league" },
});
const FALCONS_WIN = { reason: "A side did not turn up", resultType: "win", winningTeamId: "t2", beforeStart: true };
const sheet = () => {
  openMore(match);
  const { container, getByTestId } = render(<NoShow match={match} />);
  return { said: () => container.textContent, button: () => getByTestId("end-no-show") as HTMLButtonElement, tap: (id: string) => fireEvent.click(getByTestId(id)) };
};

beforeEach(() => { cleanup(); vi.clearAllMocks(); });

describe("a side that did not turn up, in the app", () => {
  it("asks which, then names the winner on the button and says that it stands", async () => {
    abandonMatch.mockResolvedValue({ success: true, error: null });
    const { said, button, tap } = sheet();
    expect(button().disabled).toBe(true);
    expect(said()).toBe("LionsFalconsBothChoose a sideBack");
    tap("choice-team1");
    expect(said()).toBe("LionsFalconsBothFalcons win without playing. They get 2 points. This cannot be taken back.Falcons winBack");
    expect(abandonMatch).not.toHaveBeenCalled();
    tap("end-no-show");
    await waitFor(() => expect(useMatchSheet.getState().open).toBe(false));
    expect(abandonMatch.mock.calls).toEqual([["m1", FALCONS_WIN]]);
    expect(toast.success.mock.calls).toEqual([["Falcons win: Lions did not turn up"]]);
    // The table and the lists are read anew.
    expect(invalidateQueries).toHaveBeenCalledWith();
  });

  it("says that nobody wins when neither came", () => {
    const { said, tap } = sheet();
    tap("choice-both");
    expect(said()).toContain("Nobody wins. Each side gets 1 point. This cannot be taken back.End the match");
  });

  it("sends it once, keeps the choice when the answer is lost, and is done when it is sent again", async () => {
    let lose: (why: Error) => void = () => undefined;
    abandonMatch.mockImplementationOnce(() => new Promise((_, reject) => { lose = reject; })).mockResolvedValue({ success: true, error: null });
    const { button, tap } = sheet();
    tap("choice-team1");
    tap("end-no-show");
    tap("end-no-show");
    expect(button().disabled).toBe(true);
    expect(abandonMatch).toHaveBeenCalledTimes(1);
    await act(async () => lose(new TypeError("Network request failed")));
    expect(toast.error.mock.calls).toEqual([[NETWORK_ERROR_MESSAGE]]);
    expect(useMatchSheet.getState()).toMatchObject({ open: true, busy: false });
    expect(button().textContent).toBe("Falcons win");
    // The server had it: it knows the same result, and says yes (`abandon-match.test.ts`).
    tap("end-no-show");
    await waitFor(() => expect(useMatchSheet.getState().open).toBe(false));
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("says so when somebody began to score it meanwhile", async () => {
    abandonMatch.mockResolvedValue({ success: false, error: "This match has begun" });
    const { tap } = sheet();
    tap("choice-team2");
    tap("end-no-show");
    await waitFor(() => expect(toast.error.mock.calls).toEqual([["This match has begun"]]));
    expect(toast.success).not.toHaveBeenCalled();
    expect(useMatchSheet.getState().open).toBe(true);
  });
});
