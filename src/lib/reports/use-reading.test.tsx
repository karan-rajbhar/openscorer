import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { reportsWaiting, readReports, actOnReport, auth } = vi.hoisted(() => ({
  reportsWaiting: vi.fn(),
  readReports: vi.fn(),
  actOnReport: vi.fn(),
  auth: { user: { id: "me" } as { id: string } | null },
}));
vi.mock("~/app/reports/actions", () => ({ reportsWaiting, readReports, actOnReport }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));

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
    actOnReport.mockResolvedValue({ data: { ...report("a", false), can: ["name"] }, error: null });
    await act(async () => expect(await result.current.act("a", "picture")).toBeNull());
    await waitFor(() => expect(result.current.query.data?.open).toMatchObject([{ id: "a", open: false, can: ["name"] }, { id: "b" }]));
    expect(actOnReport.mock.calls).toEqual([["a", "picture"]]);
    expect(await waiting()).toBe(1);
  });

  it("are read again when it could not be done, and say why", async () => {
    const { result } = renderHook(() => useReports({ open: [report("a")], closed: [] }), { wrapper });
    actOnReport.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(async () => expect(await result.current.act("a", "name")).toBe(NETWORK_ERROR_MESSAGE));
    expect(readReports).not.toHaveBeenCalled();
    actOnReport.mockResolvedValue({ data: null, error: "That can no longer be done. Look at it again." });
    readReports.mockResolvedValue({ data: { open: [], closed: [report("a", false)] }, error: null });
    await act(async () => expect(await result.current.act("a", "name")).toMatch(/no longer/));
    await waitFor(() => expect(result.current.query.data?.open).toEqual([]));
  });
});
