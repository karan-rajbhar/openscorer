import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { reportsWaiting, readReports, actOnReport, auth, told } = vi.hoisted(() => ({
  told: { success: vi.fn(), error: vi.fn() },
  reportsWaiting: vi.fn(),
  readReports: vi.fn(),
  actOnReport: vi.fn(),
  auth: { user: { id: "me" } as { id: string } | null },
}));
vi.mock("~/app/reports/actions", () => ({ reportsWaiting, readReports, actOnReport }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("sonner", () => ({ toast: told }));

import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import type { ShownReport } from "./moderate";
import { forgetWaiting } from "./on-device";
import { useReports, useReportsWaiting } from "./use-reading";

const DAY = 24 * 60 * 60 * 1000;
const report = (id: string, open = true) => ({ id, open, can: ["fine"] }) as ShownReport;

let queries: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
const aMoment = () => act(() => new Promise((r) => setTimeout(r, 10)));
/** The app opened anew: only what the device keeps is left. */
const anew = () => { queries = new QueryClient(); };
const waiting = async (inSight = true) => {
  const { result, unmount } = renderHook(() => useReportsWaiting(inSight), { wrapper });
  await aMoment();
  const found = result.current.waiting;
  unmount();
  await aMoment();
  return found;
};

beforeEach(() => {
  localStorage.clear();
  anew();
  auth.user = { id: "me" };
  reportsWaiting.mockReset().mockResolvedValue({ data: null, error: null });
  readReports.mockReset();
  actOnReport.mockReset();
  told.success.mockReset();
  told.error.mockReset();
});

describe("how many reports wait", () => {
  it("is asked once a day for who does not read them, and never without an account", async () => {
    await waiting(false);
    expect(reportsWaiting).not.toHaveBeenCalled();
    expect(await waiting()).toBeNull();
    anew();
    expect(await waiting()).toBeNull();
    expect(reportsWaiting).toHaveBeenCalledTimes(1);
    // Somebody else on the same phone.
    auth.user = { id: "you" };
    await waiting();
    expect(reportsWaiting).toHaveBeenCalledTimes(2);
    vi.spyOn(Date, "now").mockReturnValue(new Date().getTime() + DAY + 1);
    anew();
    await waiting();
    expect(reportsWaiting).toHaveBeenCalledTimes(3);
    auth.user = null;
    anew();
    await waiting();
    expect(reportsWaiting).toHaveBeenCalledTimes(3);
  });

  it("is there at once for who does, and asked again behind it", async () => {
    reportsWaiting.mockResolvedValue({ data: 3, error: null });
    expect(await waiting()).toBe(3);
    anew();
    vi.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 10 * 60_000);
    reportsWaiting.mockResolvedValue({ data: 1, error: null });
    const { result } = renderHook(() => useReportsWaiting(), { wrapper });
    expect(result.current.waiting).toBe(3);
    await waitFor(() => expect(result.current.waiting).toBe(1));
  });

  it("is not remembered when the server could not say", async () => {
    reportsWaiting.mockResolvedValue({ data: null, error: "Could not load the reports." });
    expect(await waiting()).toBeNull();
    reportsWaiting.mockResolvedValue({ data: 2, error: null });
    anew();
    expect(await waiting()).toBe(2);
  });

  // The owner has just put themselves among those who read them.
  it("is asked again once they signed out and in", async () => {
    expect(await waiting()).toBeNull();
    forgetWaiting();
    reportsWaiting.mockResolvedValue({ data: 2, error: null });
    expect(await waiting()).toBe(2);
  });
});

describe("the reports", () => {
  it("once read, are what the row goes by, without asking", async () => {
    readReports.mockResolvedValue({ data: { open: [report("a"), report("b")], closed: [report("c", false)] }, error: null });
    const { result } = renderHook(() => useReports(), { wrapper });
    await waitFor(() => expect(result.current.query.data?.open).toHaveLength(2));
    expect(await waiting()).toBe(2);
    // Whoever was told a minute ago that they do not read them, and does now.
    anew();
    expect(await waiting()).toBe(2);
    expect(reportsWaiting).not.toHaveBeenCalled();
  });

  it("come with the website's page, and are not read a second time", async () => {
    const { result } = renderHook(() => useReports({ open: [report("a")], closed: [] }), { wrapper });
    expect(result.current.query.data?.open[0]?.id).toBe("a");
    await aMoment();
    expect(readReports).not.toHaveBeenCalled();
  });

  it("are the page's own when it is opened again", async () => {
    const visit = (...open: ShownReport[]) => renderHook(() => useReports({ open, closed: [] }), { wrapper });
    const first = visit(report("a"), report("b"));
    first.unmount();
    await aMoment();
    expect(visit(report("b")).result.current.query.data?.open).toEqual([report("b")]);
    expect(readReports).not.toHaveBeenCalled();
  });

  it("stay in their place once something was done, as they are now", async () => {
    const { result } = renderHook(() => useReports({ open: [report("a"), report("b")], closed: [] }), { wrapper });
    let answer!: (of: object) => void;
    actOnReport.mockReturnValue(new Promise((r) => (answer = r)));
    act(() => {
      void result.current.act("a", "picture");
      void result.current.act("a", "picture");
      void result.current.act("b", "fine");
    });
    expect(result.current.busy).toEqual({ id: "a", what: "picture" });
    await act(async () => answer({ data: { ...report("a", false), can: ["name"] }, error: null }));
    await waitFor(() => expect(result.current.query.data?.open).toMatchObject([{ id: "a", open: false, can: ["name"] }, { id: "b" }]));
    // One thing at a time, however often it is tapped.
    expect(actOnReport.mock.calls).toEqual([["a", "picture"]]);
    expect(told.success.mock.calls).toEqual([["Picture taken off"]]);
    expect(result.current.busy).toBeNull();
    expect(await waiting()).toBe(1);
  });

  it("are read again when it could not be done, and it says why", async () => {
    const { result } = renderHook(() => useReports({ open: [report("a")], closed: [] }), { wrapper });
    readReports.mockResolvedValue({ data: { open: [], closed: [report("a", false)] }, error: null });
    // Its answer was lost: it may be done all the same.
    actOnReport.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(() => result.current.act("a", "name"));
    expect(told.error.mock.calls).toEqual([[NETWORK_ERROR_MESSAGE]]);
    await waitFor(() => expect(result.current.query.data?.open).toEqual([]));
    actOnReport.mockResolvedValue({ data: null, error: "That can no longer be done. Look at it again." });
    await act(() => result.current.act("a", "name"));
    expect(told.error.mock.lastCall![0]).toMatch(/no longer/);
  });
});
