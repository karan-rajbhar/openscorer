// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import app from "../../../mobile/app.json";

/** The app died now and then as a sheet's content changed: Reanimated took a view away while Android drew it. */
const { FILE, safeDrawing } = createRequire(import.meta.url)("../../../mobile/plugins/with-safe-drawing.js") as {
  FILE: string;
  safeDrawing: (kotlin: string) => string;
};
// A phone's build changes the file where it stands: then it is the changed one that is read here.
const reanimated = readFileSync(join(__dirname, "../../../mobile", FILE), "utf8");
const body = (kotlin: string, name: string) => new RegExp(`fun ${name}\\([^)]*\\) \\{\\n([\\s\\S]*?)\\n    \\}`).exec(kotlin)![1]!;

describe("no view is taken away while the phone draws", () => {
  const now = safeDrawing(reanimated);

  it("an event changes no views, it asks for a frame", () => {
    const event = body(now, "performOperationsRespectingDrawPass");
    expect(event).not.toMatch(/\bperformOperations\(\)/);
    expect(event).toMatch(/performNonLayoutOperations\(\)[\s\S]*startUpdatingOnAnimationFrame\(\)/);
  });

  it("the frame does the rest, and what comes up meanwhile gets the next one", () => {
    const frame = body(now, "onAnimationFrame");
    expect(frame).toMatch(/\bperformOperations\(\)[\s\S]*mCallbackPosted\.set\(false\)\s+if \(mLeftForNextFrame \|\| .*\{[^}]*startUpdatingOnAnimationFrame\(\)/);
    expect(body(now, "performOperations")).toMatch(/mLeftForNextFrame = false[\s\S]*mNativeProxy\?\.performOperations\(\)/);
  });

  it("a second build changes nothing more", () => {
    expect(safeDrawing(now)).toBe(now);
  });

  it("another Reanimated stops the build, it does not go out as it is", () => {
    expect(() => safeDrawing(now.replace(/mLeftForNextFrame/g, "somethingElse"))).toThrow("take the plugin out");
  });

  it("the app is built with it", () => {
    expect(app.expo.plugins).toContain("./plugins/with-safe-drawing");
  });
});
