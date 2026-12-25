import { describe, expect, it } from "vitest";
import { MORE, STREAM_TOOLS, TROUBLESHOOTING } from "./stream-help";

const stepsOf = (id: string) =>
  STREAM_TOOLS.find((t) => t.id === id)!.steps.join(" ");

describe("how the score gets onto a stream", () => {
  it("calls everything as the streaming app does", () => {
    const prism = stepsOf("prism");
    // PRISM's own help pages: My Studio, Widget, Web, URL, Save.
    expect(prism).toMatch(/My Studio, then Widget, then Web/);
    for (const name of ["URL", "Save"]) expect(prism).toContain(name);
    // It is turned before one is live, or not at all.
    expect(prism.indexOf("sideways")).toBeLessThan(prism.indexOf("My Studio"));
    for (const id of ["obs", "vmix"]) {
      expect(stepsOf(id)).toContain("Width to 1920 and Height to 1080");
    }
  });

  it("begins with the phone, which most people stream from", () => {
    expect(STREAM_TOOLS.map((t) => t.id)).toEqual(["prism", "obs", "vmix"]);
  });

  it("does not call another size wrong: the picture fits every window", () => {
    const said = JSON.stringify([STREAM_TOOLS, TROUBLESHOOTING]);
    expect(said).not.toMatch(/800|cut off|too small/);
  });

  it("helps with what each of them does wrong, in its own words", () => {
    for (const { id } of STREAM_TOOLS) {
      const problems = TROUBLESHOOTING[id].map(([problem]) => problem);
      expect(problems).toEqual(
        expect.arrayContaining([
          "Nothing of it is on the picture",
          "The score stands still",
        ]),
      );
    }
    // A phone has no such field.
    expect(JSON.stringify(TROUBLESHOOTING.prism)).not.toMatch(/CSS|1920/);
  });

  it("is said in few and plain words, for a phone too", () => {
    const said = STREAM_TOOLS.flatMap((t) => [
      ...t.steps,
      ...TROUBLESHOOTING[t.id].flat(),
    ]);
    for (const text of said) {
      expect(text.length, text).toBeLessThanOrEqual(130);
      expect(text, text).not.toMatch(/overlay\b|\buser|website|[–—]| - /);
    }
    for (const { title, note } of Object.values(MORE)) {
      expect(`${title} ${note}`).not.toMatch(/overlay\b|\buser|website|safe.?zone|[–—]| - /i);
      expect(note.length, note).toBeLessThanOrEqual(160);
    }
  });
});
