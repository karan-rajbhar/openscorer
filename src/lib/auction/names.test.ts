import { describe, expect, it } from "vitest";
import { namesFrom } from "./names";

describe("the names in a pasted list", () => {
  it("are one on each line, or between commas", () => {
    expect(namesFrom("Imran Qureshi\nSandeep Patil\n\nAsha Rao")).toEqual([
      "Imran Qureshi",
      "Sandeep Patil",
      "Asha Rao",
    ]);
    expect(namesFrom("Imran Qureshi, Sandeep Patil; Asha Rao")).toEqual([
      "Imran Qureshi",
      "Sandeep Patil",
      "Asha Rao",
    ]);
  });

  it("lose the numbering and bullets of a chat message", () => {
    expect(
      namesFrom(
        "1. Imran Qureshi\n2) Sandeep  Patil\n- Asha Rao\n• Dev\n12 Bala",
      ),
    ).toEqual(["Imran Qureshi", "Sandeep Patil", "Asha Rao", "Dev", "Bala"]);
  });

  it("keep a hyphenated or dotted name whole", () => {
    expect(namesFrom("Anne-Marie D'Souza\nK. L. Rahul")).toEqual([
      "Anne-Marie D'Souza",
      "K. L. Rahul",
    ]);
  });

  it("keep a name given twice once, and drop what is no name", () => {
    expect(namesFrom("Asha Rao\nasha rao\nx\n3.\n  ")).toEqual(["Asha Rao"]);
    expect(namesFrom("")).toEqual([]);
  });
});
