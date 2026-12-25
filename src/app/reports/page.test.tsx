import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("no such page");
  },
  useRouter: () => ({ refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/reports",
}));
const { state, told } = vi.hoisted(() => ({
  state: { ds: null as unknown, me: null as string | null },
  told: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: told }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: state.me ? { id: state.me } : null }) }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null),
      }),
  };
});

import { ReportsRow } from "~/components/reports/reports-row";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { keepWaiting } from "~/lib/reports/on-device";
import { addLine, addReport, reportId } from "~/lib/reports/store";
import { NAME_REMOVED, YOUR_OWN } from "~/lib/reports/words";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import ReportsPage, { generateMetadata } from "./page";

let ds: MemoryDataSource;
const open = async () => render(await ReportsPage(), { wrapper: QueryProvider });
const card = (name: string) => screen.getAllByRole("listitem").find((li) => li.textContent.includes(name))!;
const tap = (inside: HTMLElement, name: string) => act(async () => void fireEvent.click(within(inside).getByRole("button", { name })));

beforeEach(async () => {
  localStorage.clear();
  getQueryClient().clear();
  told.success.mockReset();
  told.error.mockReset();
  state.me = "mod";
  ds = new MemoryDataSource({
    moderators: [{ id: "mod" }, { id: "mod2" }],
    users: [
      { id: "mod", full_name: "Mira Das" },
      { id: "mod2", full_name: "Noel Dias" },
      { id: "asha", full_name: "Asha Menon" },
      { id: "maker", full_name: "Rude Name" },
    ],
    teams: [
      { id: "t1", name: "Rude XI", created_by: "maker", logo_url: null },
      { id: "t2", name: "Mira's team", created_by: "mod", logo_url: null },
    ],
  });
  state.ds = ds;
  const send = async (id: string, name: string, maker: string, minute: string) =>
    addReport(ds, { kind: "team", id, name, maker, by: "asha", why: "rude" }, new Date(`2026-12-24T10:${minute}:00Z`));
  const { key } = await send("t1", "Rude XI", "maker", "03");
  await addLine(ds, reportId("team", "t1"), key!, "<b>They</b> swear in the name");
  await send("t2", "Mira's team", "mod", "02");
  await send("t3", "Gone XI", "maker", "01");
});

describe("the reports, on the website", () => {
  it.each([["asha"], [null]])("are no page to anybody else (%s)", async (me) => {
    state.me = me;
    await expect(ReportsPage()).rejects.toThrow("no such page");
    expect(await generateMetadata()).toEqual({});
  });

  it("show what it is, why, and what was typed as it was typed", async () => {
    await open();
    expect(await generateMetadata()).toEqual({ title: "Reports" });
    const rude = card("Rude XI");
    expect(rude).toHaveTextContent("Team made by Rude Name, reported once");
    expect(rude).toHaveTextContent("Something rude or hateful");
    expect(within(rude).getByText("<b>They</b> swear in the name")).toBeInTheDocument();
    expect(within(rude).getByRole("link")).toHaveAttribute("href", "/teams/t1");
    expect(rude.textContent).not.toContain("Asha");
    // Where there is nothing to tap, it says why.
    expect(card("Mira's team")).toHaveTextContent(YOUR_OWN);
    expect(within(card("Mira's team")).queryByRole("button")).toBeNull();
    const gone = card("Gone XI");
    expect(gone).toHaveTextContent("It is no longer here.");
    expect(within(gone).queryByRole("link")).toBeNull();
    expect(within(gone).getByRole("button", { name: "Close the report" })).toBeInTheDocument();
  });

  it("ask before anything is done, and stay in their place after it", async () => {
    await open();
    await tap(card("Rude XI"), "Take the name off");
    await tap(screen.getByRole("dialog", { name: "Take the name off?" }), "Cancel");
    expect((await ds.getById("teams", "t1"))!.name).toBe("Rude XI");
    await tap(card("Rude XI"), "Take the name off");
    await tap(screen.getByRole("dialog"), "Take the name off");
    await waitFor(() => expect(card(NAME_REMOVED)).toBeDefined());
    expect((await ds.getById("teams", "t1"))!.name).toBe(NAME_REMOVED);
    const done = screen.getAllByRole("listitem")[0]!;
    expect(done).toHaveTextContent(NAME_REMOVED);
    expect(done).toHaveTextContent("Name taken off");
    expect(done).toHaveTextContent("Mira Das");
    expect(within(done).getAllByRole("button").map((b) => b.textContent)).toEqual(["Block the account"]);
    expect(told.success).toHaveBeenCalledWith("Name taken off");
  });

  it("one thing at a time: until it is done, no other button answers", async () => {
    await open();
    let done = () => {};
    vi.spyOn(ds, "getById").mockReturnValueOnce(new Promise((r) => (done = () => r({ id: "mod" }))));
    await tap(card("Gone XI"), "Close the report");
    await tap(screen.getByRole("dialog"), "Close the report");
    for (const button of within(card("Rude XI")).getAllByRole("button")) expect(button).toBeDisabled();
    await act(async () => done());
    await waitFor(() => expect(within(card("Rude XI")).getByRole("button", { name: "Take the name off" })).toBeEnabled());
  });

  it("say why something could not be done", async () => {
    await open();
    await ds.update("teams", "t1", { created_by: "mod2" });
    await tap(card("Rude XI"), "Take the name off");
    await tap(screen.getByRole("dialog"), "Take the name off");
    expect(told.error).toHaveBeenCalledWith(expect.stringMatching(/another moderator/));
  });

  it("say so when there are none, and list what was dealt with", async () => {
    for (const { id } of ds.all("reports")) await ds.update("reports", id, { open_at: null, closed_at: "2026-12-24T11:00:00Z", done: [{ what: "fine", by: "mod2", at: "2026-12-24T11:00:00Z" }] });
    await open();
    expect(screen.getByText("Nothing to look at")).toBeInTheDocument();
    expect(card("Rude XI")).toHaveTextContent("Closed, nothing changed");
    expect(card("Rude XI")).toHaveTextContent("Noel Dias");
    // What was done can still be followed by more only when it is reported again.
    expect(within(card("Rude XI")).queryByRole("button")).toBeNull();
  });
});

describe("the row that leads there", () => {
  const row = () => render(<ReportsRow />, { wrapper: QueryProvider });

  it("is there with how many wait, for who reads them", async () => {
    row();
    expect(await screen.findByRole("link", { name: /Reports/ })).toHaveAttribute("href", "/reports");
    expect(screen.getByRole("link")).toHaveTextContent("3");
  });

  it("is nothing for everybody else", async () => {
    state.me = "asha";
    const { container } = row();
    await waitFor(() => expect(localStorage.getItem("openscorer-reports")).toContain('"waiting":null'));
    expect(container).toBeEmptyDOMElement();
  });

  it("is drawn by the browser as by the server, though the device remembers how many wait", async () => {
    const page = <QueryProvider><ReportsRow /></QueryProvider>;
    const el = document.createElement("div");
    el.innerHTML = renderToString(page);
    getQueryClient().clear();
    keepWaiting("mod", 3);
    document.body.append(el);
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(el, page, { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(within(el).getByRole("link")).toHaveTextContent("3");
    act(() => root.unmount());
    el.remove();
  });
});
