// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { APP_PAGES, SITE_PAGES } from "../app-links/__fixtures__/pages";
import { parts } from "../app-auction/__fixtures__/parts";
import { CONTACT } from "./contact";
import { PRIVACY } from "./privacy";
import { TERMS } from "./terms";
import { BY_CONTINUING, LAST_CHANGED, OFFICER, piecesOf, SUPPORT_EMAIL, type LegalText } from "./text";

// As in `run-page.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

/** What the app did, in order; whether the phone has an app for mail. */
const did: string[] = [];
const phone = { mail: true };
Object.assign(parts, {
  Linking: { openURL: (url: string) => (did.push(url), phone.mail ? Promise.resolve() : Promise.reject(new Error("No Activity found"))) },
  Clipboard: { setString: (text: string) => did.push(`copied ${text}`) },
  toast: { info: (...said: unknown[]) => did.push(JSON.stringify(said)) },
  go: (path: string) => did.push(path),
});
const APP = "../../../mobile";
for (const file of [`${APP}/node_modules/react-native`, "@/ui/go", "@/bridge/toast"]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/ui/screen", () => ({ Screen: parts.View }));
vi.doMock("@/ui/text", () => ({ T: ({ children, onPress }: { children: ReactNode; onPress?: () => void }) => <span onClick={onPress}>{children}</span> }));
vi.doMock("@/legal/legal-page", () => vi.importActual(`${APP}/src/legal/legal-page`));

type Page = { default: ComponentType };
const page = async (path: string) => ((await import(path)) as Page).default;
const PAGES: [string, LegalText, ComponentType][] = [
  ["the site's privacy policy", PRIVACY, await page("../../app/privacy/page")],
  ["the site's terms", TERMS, await page("../../app/terms/page")],
  ["the app's privacy policy", PRIVACY, await page(`${APP}/src/app/privacy`)],
  ["the app's terms", TERMS, await page(`${APP}/src/app/terms`)],
  ["the site's contact page", CONTACT, await page("../../app/contact/page")],
  ["the app's contact page", CONTACT, await page(`${APP}/src/app/contact`)],
];

const plain = (text: string) => piecesOf(text).map((p) => (typeof p === "string" ? p : p.words)).join("");
const wordsOf = ({ sections }: LegalText) => sections.flatMap(({ title, body }) => [title, ...body.flat()]);
const linksIn = (texts: string[]) => texts.flatMap(piecesOf).flatMap((p) => (typeof p === "string" ? [] : [p.to]));
const ALL = [...wordsOf(PRIVACY), ...wordsOf(TERMS), ...wordsOf(CONTACT), BY_CONTINUING, PRIVACY.lead, TERMS.lead, CONTACT.lead];

const AppTerms = PAGES[3]![2];

beforeEach(() => { cleanup(); did.length = 0; phone.mail = true; });

describe("the terms, the privacy policy and the contact page", () => {
  it.each(PAGES)("%s: every section in full, and the day it last changed", (_which, text, Page) => {
    const { container } = render(<Page />);
    const shown = container.textContent;
    for (const words of [text.lead, LAST_CHANGED, ...wordsOf(text)]) expect(shown).toContain(plain(words));
    expect(shown).not.toMatch(/\]\(|\*\*/);
  });

  it("name nothing that is not there, on the site or in the app", () => {
    for (const link of linksIn(ALL)) {
      if (link === `mailto:${SUPPORT_EMAIL}`) continue;
      expect(SITE_PAGES, link).toContain(link);
      expect(APP_PAGES, link).toContain(link);
    }
  });

  // India's rules want both one step from Home; what the footer and More show is held by their own tests.
  it("say who looks after complaints and where to write, each of them", () => {
    for (const text of [PRIVACY, TERMS, CONTACT]) {
      const words = wordsOf(text).map(plain).join(" ");
      expect(words, text.title).toContain(OFFICER);
      expect(words, text.title).toContain(SUPPORT_EMAIL);
      expect(words, text.title).toContain("Grievance Officer");
    }
  });

  // Nobody is shown who sent a report, and it asks for no address (`~/lib/reports`): there is nobody to write back to.
  it("promise an answer to whoever writes, and say that a report gets none", () => {
    const [report, , soon] = CONTACT.sections.map(({ body }) => body.flat().map(plain).join(" "));
    expect(report).toContain("a report gets no answer.");
    expect(soon).toMatch(/^When you write to us, .*24 hours/);
  });

  // Signing in counts as a yes (`accept`), so nobody may do it without having been told.
  it("stand under every button that signs in", () => {
    const files = ["src", "mobile/src"].flatMap((dir) => readdirSync(dir, { recursive: true }).map((file) => join(dir, String(file))));
    const signIn = files.filter((file) => /(?<!\.test)\.tsx$/.test(file) && /await signInWithGoogle\(|=> signInWithGoogle\(/.test(readFileSync(file, "utf8")));
    expect(signIn).toHaveLength(3);
    for (const file of signIn) expect(readFileSync(file, "utf8"), file).toMatch(/<ByContinuing \/>|text=\{BY_CONTINUING\}/);
  });

  it("the app opens their links itself, and the phone's own mail", () => {
    const { getAllByText } = render(<AppTerms />);
    fireEvent.click(getAllByText("Privacy policy")[0]!);
    fireEvent.click(getAllByText(SUPPORT_EMAIL)[0]!);
    expect(did).toEqual(["/privacy", `mailto:${SUPPORT_EMAIL}`]);
  });

  it("a phone without an app for mail gets the address to put in elsewhere, and hears so", async () => {
    phone.mail = false;
    const { getAllByText } = render(<AppTerms />);
    fireEvent.click(getAllByText(SUPPORT_EMAIL)[0]!);
    await vi.waitFor(() => expect(did).toHaveLength(3));
    expect(did[1]).toBe(`copied ${SUPPORT_EMAIL}`);
    expect(did[2]).toContain(SUPPORT_EMAIL);
  });

  it("are in plain words: no dash for a pause, no emoji, no sentence nobody gets to the end of", () => {
    for (const words of ALL.map(plain)) {
      expect(words).not.toMatch(/[–—]| - |\p{Extended_Pictographic}/u);
      expect(words).not.toMatch(/\busers?\b|\bpursuant\b|\bherein\b|\bshall\b/i);
      for (const sentence of words.split(/(?<=[.:?!])\s/)) expect(sentence.split(" ").length, sentence).toBeLessThanOrEqual(32);
    }
  });
});
