import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendReport, addToReport, auth, told } = vi.hoisted(() => ({
  sendReport: vi.fn(),
  addToReport: vi.fn(),
  auth: { user: { id: "me" } as { id: string } | null },
  told: vi.fn(),
}));
vi.mock("~/app/reports/actions", () => ({ sendReport, addToReport }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("sonner", () => ({ toast: { error: told } }));

import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { useReport } from "./use-report";
import type { ReportReason } from "./words";

const maker = { id: "x", name: "Asha Menon" };
const report = () => renderHook(() => useReport("team", "t1"));

beforeEach(() => {
  localStorage.clear();
  auth.user = { id: "me" };
  told.mockReset();
  sendReport.mockReset().mockResolvedValue({ data: { key: "k", maker }, error: null });
  addToReport.mockReset().mockResolvedValue({ error: null });
});

describe("a report", () => {
  it("is sent as a reason is tapped, once", async () => {
    let answer!: (with_: unknown) => void;
    sendReport.mockReturnValue(new Promise((done) => { answer = done; }));
    const { result } = report();
    act(() => {
      void result.current.send("rude");
      void result.current.send("picture");
    });
    expect(result.current.sending).toBe("rude");
    expect(result.current.sent).toBeNull();
    await act(async () => answer({ data: { key: "k", maker }, error: null }));
    expect(sendReport.mock.calls).toEqual([["team", "t1", "rude"]]);
    // What it was is needed after it: some of them are thanked for with more.
    expect(result.current).toMatchObject({ sent: { key: "k", maker, why: "rude" }, sending: null, error: null });
  });

  it("says why it did not go, and goes at the next tap", async () => {
    sendReport.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { result } = report();
    await act(() => result.current.send("rude"));
    expect(result.current).toMatchObject({ sent: null, sending: null, error: NETWORK_ERROR_MESSAGE });
    sendReport.mockResolvedValueOnce({ data: null, error: "That is no longer here." });
    await act(() => result.current.send("rude"));
    expect(result.current.error).toBe("That is no longer here.");
    await act(() => result.current.send("rude"));
    expect(result.current).toMatchObject({ sent: { key: "k", maker }, error: null });
    expect(told).not.toHaveBeenCalled();
  });

  it("says so too when its sheet was closed before the answer", async () => {
    let fail!: (why: Error) => void;
    sendReport.mockReturnValue(new Promise((_, no) => { fail = no; }));
    const { result, unmount } = report();
    act(() => void result.current.send("rude"));
    unmount();
    await act(async () => fail(new TypeError("Failed to fetch")));
    expect(told).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE);
  });

  it("takes one line after it, and keeps the way to it while that did not go", async () => {
    const { result } = report();
    await act(() => result.current.send("other"));
    addToReport.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(() => result.current.addLine("It is my photo"));
    expect(result.current).toMatchObject({ added: false, error: NETWORK_ERROR_MESSAGE, sent: { key: "k" } });
    await act(() => result.current.addLine("It is my photo"));
    expect(result.current).toMatchObject({ added: true, error: null });
    expect(addToReport.mock.calls).toEqual([["team", "t1", "k", "It is my photo"], ["team", "t1", "k", "It is my photo"]]);
  });
});

describe("a second report of the same thing", () => {
  const again = async (why: ReportReason = "rude") => {
    const { result } = report();
    await act(() => result.current.send(why));
    return result.current.sent;
  };

  it("is left out by the device of who is not signed in, for a week", async () => {
    auth.user = null;
    await again();
    // Thanked all the same.
    expect(await again()).toEqual({ key: null, maker: null, why: "rude" });
    expect(sendReport).toHaveBeenCalledTimes(1);
    vi.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 8 * 24 * 60 * 60 * 1000);
    expect(await again()).toEqual({ key: "k", maker, why: "rude" });
    expect(sendReport).toHaveBeenCalledTimes(2);
  });

  it("goes all the same when it is about a picture that is hidden at once: it may be another one", async () => {
    auth.user = null;
    await again();
    expect(await again("sexual")).toMatchObject({ key: "k" });
    expect(await again("child")).toMatchObject({ key: "k", why: "child" });
    expect(await again("child")).toMatchObject({ key: "k" });
    expect(sendReport).toHaveBeenCalledTimes(4);
  });

  it("is told apart by the server for who is", async () => {
    await again();
    await again();
    expect(sendReport).toHaveBeenCalledTimes(2);
  });

  it("goes where nothing can be remembered", async () => {
    auth.user = null;
    localStorage.setItem("openscorer-reported", "{nope");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(await again()).toMatchObject({ key: "k", maker });
  });
});
