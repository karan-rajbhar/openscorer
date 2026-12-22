import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * Chrome on Android restarts the on-screen keyboard when a focused input's
 * Enter label or kind of keyboard changes. In the middle of a word Samsung's
 * keyboard then types the next letter over the ones already there, so a
 * name could not be typed. These are therefore fixed text on every input.
 */
it("no input changes its phone keyboard while it is typed in", () => {
  const changing = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .filter((file) =>
      /\b(enterKeyHint|inputMode)=\{/.test(
        readFileSync(join("src", file), "utf8"),
      ),
    );
  expect(changing).toEqual([]);
});
