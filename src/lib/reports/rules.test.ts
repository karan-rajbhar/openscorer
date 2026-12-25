// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BLOCKS } from "~/lib/blocks/store";
import { KEPT, REPORTS } from "./store";

const rules = readFileSync("firestore.rules", "utf8").replace(/\/\/.*$/gm, "");

it.each([REPORTS, "moderators", BLOCKS])("lets no browser or phone read or write %s", (name) => {
  const lines = rules.split("\n").filter((line) => line.includes(`match /${name}/`));
  expect(lines.map((line) => line.replace(/\s+/g, " ").trim())).toEqual([
    `match /${name}/{id} { allow read, write: if false; }`,
  ]);
});

it("nor what was taken off: no rule of the files names its folder, so the last one refuses it", () => {
  const files = readFileSync("storage.rules", "utf8").replace(/\/\/.*$/gm, "");
  const matches = [...files.matchAll(/match (\/\S+)\s*\{([^}]*)\}/g)].map(([, path, rule]) => [path, rule!.trim()]);
  expect(matches.filter(([path]) => path!.startsWith(`/${KEPT}/`))).toEqual([]);
  expect(matches.at(-1)).toEqual(["/{allPaths=**}", "allow read, write: if false;"]);
});

it("and no rule stands for every collection", () => {
  // `match /{anything}` or `{anything=**}` would open them all the same.
  expect(rules).not.toMatch(/match \/\{(?!database\})/);
});
