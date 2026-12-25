// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts, went } from "../app-auction/__fixtures__/parts";

// As in `texts.test.tsx`: the app's sheet needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render, within } = await import("@testing-library/react");
const screen = within(document.body);

/** Where they are, who they are, and what the server knows of them. */
const now = { path: "/", uid: "asha" as string | null, has: 0, there: true };
vi.doMock("~/app/terms/actions", () => ({
  getAcceptedTerms: async () => { if (!now.there) throw new TypeError("Failed to fetch"); return { version: now.has }; },
  acceptTerms: async (version: number) => { if (!now.there) throw new TypeError("Failed to fetch"); now.has = version; return true; },
}));
const useAuth = () => ({ user: now.uid ? { id: now.uid } : null, loading: false });
vi.doMock("~/lib/auth", () => ({ useAuth }));
vi.doMock("next/navigation", () => ({ usePathname: () => now.path, useRouter: () => ({ push: (to: string) => went.push(to) }) }));
Object.assign(parts, { useAuth, usePathname: () => now.path, go: (to: string) => went.push(to) });
const APP = "../../../mobile";
for (const file of ["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`)) vi.doMock(file, () => parts);
for (const file of ["@/ui/go", "@/ui/button", "@/ui/card", "@/ui/list", "@/ui/sheet"]) vi.doMock(file, () => parts);
vi.doMock("@/ui/text", () => ({ T: ({ children }: { children: ReactNode }) => <p>{children}</p> }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { AcceptTerms } = await import("~/components/legal/accept-terms");
const { TermsSheet } = (await import(`${APP}/src/legal/terms-sheet`)) as { TermsSheet: ComponentType };
const { RulesAgain: OnSite } = await import("~/components/legal/rules-again");
const { RulesAgain: InApp } = (await import(`${APP}/src/legal/rules-again`)) as { RulesAgain: ComponentType<{ uid: string }> };
const { useAccepted } = await import("./accepted");
const { ASK, RULES } = await import("./words");
const { TERMS_VERSION } = await import("./text");

/** What a tap on a text does: the site has a link, the app opens the page. */
const readOnSite = (title: string) => went.push(screen.getByRole("link", { name: new RegExp(`^${title}`) }).getAttribute("href")!);
const readInApp = (title: string) => fireEvent.click(screen.getByText(new RegExp(`^${title} `)));
const BOTH = [
  { on: "the site", Ask: AcceptTerms, home: "/dashboard", read: readOnSite, close: () => fireEvent.click(screen.getByRole("button", { name: "Close" })) },
  { on: "the app", Ask: TermsSheet, home: "/", read: readInApp, close: () => fireEvent.click(screen.getByTestId("pull-down")) },
];

const shown = () => document.body.textContent!.includes(ASK.title);

beforeEach(() => {
  cleanup();
  localStorage.clear();
  went.length = 0;
  Object.assign(now, { path: "/", uid: "asha", has: 0, there: true });
  useAccepted.setState(useAccepted.getInitialState(), true);
});

describe.each(BOTH)("the question about the terms, on $on", ({ Ask, home, read, close }) => {
  const open = async (path: string) => {
    now.path = path;
    const page = render(<Ask />);
    await act(async () => undefined);
    return { at: async (to: string) => { now.path = to; await act(async () => page.rerender(<Ask />)); } };
  };

  it("stands on Home with both texts to read, and one tap answers it for good", async () => {
    const page = await open(home);
    expect(shown()).toBe(true);
    read("Terms");
    read("Privacy policy");
    expect(went).toEqual(["/terms", "/privacy"]);
    await act(async () => { fireEvent.click(screen.getByText(ASK.yes)); });
    expect(shown()).toBe(false);
    expect(now.has).toBe(TERMS_VERSION);
    await page.at("/teams/create");
    expect(shown()).toBe(false);
  });

  it("makes way for the text, and is there again on the way back", async () => {
    const page = await open(home);
    await page.at("/terms");
    expect(shown()).toBe(false);
    await page.at(home);
    expect(shown()).toBe(true);
  });

  it("closed on Home, it leaves them there in peace", async () => {
    await open(home);
    await act(async () => { close(); });
    expect(shown()).toBe(false);
    expect(went).toEqual([]);
    expect(now.has).toBe(0);
  });

  it("closed before a form, it leads back to Home: nothing is made without a yes", async () => {
    const page = await open("/teams/create");
    await act(async () => { close(); });
    expect(went).toEqual([home]);
    await page.at(home);
    expect(shown()).toBe(false);
  });

  it("stays away from a match, from whoever is not signed in, and without a signal", async () => {
    const page = await open("/matches/x1/score");
    expect(shown()).toBe(false);
    now.uid = null;
    await page.at(home);
    expect(shown()).toBe(false);
    Object.assign(now, { uid: "asha", there: false });
    await page.at(home);
    expect(shown()).toBe(false);
  });
});

describe.each([
  { on: "the site", Card: OnSite, read: () => went.push(screen.getByRole("link", { name: RULES.read }).getAttribute("href")!), home: "src/app/dashboard/page.tsx" },
  { on: "the app", Card: InApp, read: () => fireEvent.click(screen.getByText(RULES.read)), home: "mobile/src/app/(tabs)/index.tsx" },
])("the rules, in short, on $on", ({ Card, read, home }) => {
  const there = () => document.body.textContent!.includes(RULES.title);

  it("are a card with the way to all of them, until OK", async () => {
    useAccepted.setState({ uid: "asha", version: TERMS_VERSION, told: true, since: Date.now() });
    const { rerender } = render(<Card uid="asha" />);
    expect(there()).toBe(false);
    await act(async () => useAccepted.setState({ since: Date.now() - 91 * 24 * 60 * 60 * 1000 }));
    expect(document.body.textContent).toContain(RULES.note);
    read();
    expect(went).toEqual(["/terms"]);
    expect(there()).toBe(true);
    await act(async () => { fireEvent.click(screen.getByText(RULES.ok)); });
    expect(there()).toBe(false);
    rerender(<Card uid="asha" />);
    expect(there()).toBe(false);
  });

  // Nobody has it before them who scores, watches or bids.
  it("stand on Home and nowhere else", () => {
    expect(readFileSync(home, "utf8")).toContain("<RulesAgain ");
    const root = home.startsWith("src") ? "src/app" : "mobile/src";
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"));
    expect(files.filter((file) => readFileSync(`${root}/${file}`, "utf8").includes("<RulesAgain ")).map((file) => `${root}/${file}`)).toEqual([home]);
  });
});

it("hangs at the root of both, so that no page can go without it", () => {
  expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("<AcceptTerms />");
  expect(readFileSync("mobile/src/app/_layout.tsx", "utf8")).toContain("<TermsSheet />");
});
