import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { figCell, figHead, figTable } from "./fig-table";

describe("figure table classes", () => {
  it("are plain strings in a module a server component can import", () => {
    // A "use client" module's exports reach a server component as client
    // references, not strings: the table would lose its classes.
    const source = readFileSync(
      join(process.cwd(), "src/components/ds/fig-table.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    for (const c of [figTable, figHead, figCell]) {
      expect(typeof c).toBe("string");
    }
    expect(figCell).toContain("text-right");
  });
});
