import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Without one the bar says "tournaments/[id]/auction/rules" for a moment.
it("every page of the app has its title in the root layout", () => {
  const app = join(process.cwd(), "mobile/src/app");
  const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith("_layout.tsx") && !file.startsWith("(tabs)"))
    .map((file) => file.replace(/\.tsx$/, ""));
  const layout = readFileSync(join(app, "_layout.tsx"), "utf8");
  const titled = [...layout.matchAll(/<Stack\.Screen name="([^"]+)" options=\{\{.*\btitle: "[^"]/g)].map(([, name]) => name!);
  expect(titled.sort()).toEqual(["(tabs)", ...pages].sort());
});
