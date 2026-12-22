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
