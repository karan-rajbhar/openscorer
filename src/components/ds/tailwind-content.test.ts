// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { beforeAll, describe, expect, it } from "vitest";

/*
 * Tailwind only generates the classes it finds in the files it scans. The
 * figure table's class strings live in a plain .ts module (so server
 * components can import them); when the scan covered only .tsx files their
 * first:/last: variants silently vanished from the CSS, and table name
 * columns collapsed. Tests do not render with Tailwind, so build the CSS.
 */
describe("the stylesheet", () => {
  let css = "";
  beforeAll(async () => {
    const from = join(process.cwd(), "src/styles/globals.css");
    const out = await postcss([tailwind()]).process(readFileSync(from, "utf8"), {
      from,
    });
    css = out.css;
  }, 30_000);

  /** Every class of the figure table's module that names a variant. */
  const figTable = () =>
    [
      ...new Set(
        readFileSync(
          join(process.cwd(), "src/components/ds/fig-table.ts"),
          "utf8",
        ).match(/(?<=["\s])(?:first|last):[a-z0-9-]+(?=["\s])/g),
      ),
    ].map((c) => `.${c.replace(":", "\\:")}`);

  it("has the classes that live in .ts modules", () => {
    expect(figTable().length).toBeGreaterThan(0);
    for (const name of figTable()) expect(css).toContain(name);
  });

  it("leaves out what only a test names", () => {
    // Written nowhere else: mt-[1234.5px]
    expect(css).not.toContain("1234.5px");
  });

  it("spaces a stack above each child after the first, not below", () => {
    // Below, a child hidden on phones leaves its gap behind. Ours has to come
    // after Tailwind's own rule of the same name to undo it.
    const theirs = css.indexOf(":where(.space-y-4 > :not(:last-child))");
    const undone = css.indexOf(":where(.space-y-4 > *)");
    expect(undone).toBeGreaterThan(theirs);
    expect(css).toMatch(
      /\.space-y-4 > :not\(\[hidden\]\) ~ :not\(\[hidden\]\)\s*{\s*margin-top: calc\(var\(--spacing\) \* 4\)/,
    );
  });

  it("reads our variables where they are used, not once for the page", () => {
    // .sunlight-mode and the overlays change them for a part of it.
    expect(css).toMatch(/\.bg-background\s*{\s*background-color: hsl\(var\(--background\)\)/);
    expect(css).toMatch(/\.font-score\s*{\s*font-family: var\(--score-face\)/);
  });
});
