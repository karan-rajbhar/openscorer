import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** They say it of something that is no action, or ask whether it was said. */
const MAY = [
  "auction/setup/player-edit.tsx",
  "auction/setup/players-paste.tsx",
  "bridge/call-action.ts",
  "bridge/toast.ts",
  "claims/answer.tsx",
  "claims/use-thats-me.ts",
  "data/photos.ts",
  "files/send-file.ts",
];

// An app that is there before the site blamed the connection (`whyNotDone`).
it("nothing in the app takes every action that was not done for a bad connection", () => {
  const app = join(process.cwd(), "mobile/src");
  const code = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(app, file), "utf8") }));
  expect(code.filter(({ text }) => text.includes("NETWORK_ERROR_MESSAGE")).map(({ file }) => file).sort()).toEqual(MAY);
  expect(code.filter(({ text }) => /catch\(\(\) => .*NETWORK_ERROR_MESSAGE/.test(text)).map(({ file }) => file)).toEqual([]);
});
