import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const SRC = join(process.cwd(), "mobile/src");
const read = (file: string) => readFileSync(join(SRC, file), "utf8");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx") && !file.startsWith("ui/"));
/** A finger along what lies under the choice opens the one beside it. */
const TURNS = /<TabbedPage\b|<Swipe\b|\buseSwipe\(/;

const FORM = "An answer in a form: a finger that slips must not change it";
const IN_TAB = "In a tab, where a finger already opens the page's next tab";
/** Choices side by side that take a tap only, and why. */
const TAPPED: Record<string, string> = {
  "matches/innings-tabs.tsx": IN_TAB,
  "tournaments/matches.tsx": IN_TAB,
  "new-match/details-sheet.tsx": FORM,
  "new-match/overs-sheet.tsx": FORM,
  "scoring/ball-sheets.tsx": FORM,
  "scoring/break-sheet.tsx": FORM,
  "scoring/keypad.tsx": FORM,
  "scoring/pick-sheets.tsx": FORM,
  "scoring/rain-sheet.tsx": FORM,
  "scoring/tool-sheets.tsx": FORM,
  "streams/settings.tsx": FORM,
  "tournaments/send-times.tsx": FORM,
  "tournaments/team-view.tsx": FORM,
  "tournaments/times.tsx": FORM,
  "tournaments/when-fields.tsx": FORM,
};

it("lists beside each other are turned with a finger, or it says here why not", () => {
  const tapped = files.filter((file) => /<(Tabs|Segmented)\b/.test(read(file)) && !TURNS.test(read(file)));
  expect(tapped.sort()).toEqual(Object.keys(TAPPED).sort());
});

// From anywhere, as an iPhone has it, a finger to the right would leave the page and not open the tab before.
it("an iPhone goes back from its edge only where a finger turns the page", () => {
  const layout = read("app/_layout.tsx").split("\n");
  /** What a page draws from a file of its own counts too, but not what opens in a sheet over it. */
  const turned = (page: string) => TURNS.test(read(page)) || [...read(page).matchAll(/from "@\/([^"]+)"/g)].some(([, part]) => files.includes(`${part}.tsx`) && /\buseSwipe\(/.test(read(`${part}.tsx`)));
  const fromEdge = (page: string) => read(page).includes("fullScreenGestureEnabled: false") || layout.some((line) => line.includes(`name="${page.slice(4, -4)}"`) && line.includes("...EDGE_BACK"));
  const pages = files.filter((file) => file.startsWith("app/") && !file.startsWith("app/(tabs)/") && turned(file));
  expect(pages).toContain("app/matches/[id]/index.tsx");
  expect(pages.filter((page) => !fromEdge(page))).toEqual([]);
});
