// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("lets browsers open an uploaded file, never list or change them", () => {
  const rules = readFileSync("storage.rules", "utf8").replace(/\/\/.*$/gm, "");
  const allowed = [...rules.matchAll(/allow ([\w, ]+): if ([^;]+);/g)]
    .filter(([, , condition]) => condition !== "false")
    .map(([, methods]) => methods);
  expect(allowed).toEqual(["get", "get", "get", "get"]);
});

it("tells no browser who deleted their account", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const [, said] = /match \/account_deletions\/\{id\}\s*\{([^}]*)\}/.exec(rules)!;
  expect(said!.trim()).toBe("allow read, write: if false;");
});
