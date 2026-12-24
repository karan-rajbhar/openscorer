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

  it("lose whatever else a chat puts around them", () => {
    expect(
      namesFrom(
        "1.) Asha Rao\n(2) Dev Patel\n- 3. Bala Iyer\n4\ufe0f\u20e3 Ola Reed\n\u{1f449} Chetan Shah \u2705\n*Ash Rooks* -",
      ),
    ).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
      "Ola Reed",
      "Chetan Shah",
      "Ash Rooks",
    ]);
    expect(namesFrom("\u0967. \u0906\u0936\u093e \u0930\u093e\u0935")).toEqual([
      "\u0906\u0936\u093e \u0930\u093e\u0935",
    ]);
  });

  it("never carry a phone number onto a public page", () => {
    expect(
      namesFrom(
        "Asha Rao 98765 43210\nDev Patel: +91-9876543210\n9876543210\nBala 2",
      ),
    ).toEqual(["Asha Rao", "Dev Patel", "Bala 2"]);
    expect(namesFrom("98765 43210 \u0930\u093e\u0935")).toEqual([
      "\u0930\u093e\u0935",
    ]);
  });

  it("lose the time and the sender of several messages copied together", () => {
    expect(
      namesFrom(
        "[24/12, 6:45 pm] Asha Rao: Dev Patel\n[6:46 pm, 24/12/2025] Ola Reed: 2. Bala Iyer",
      ),
    ).toEqual(["Dev Patel", "Bala Iyer"]);
  });

  it("are not the headings between them", () => {
    expect(
      namesFrom("Players list :-\nAsha Rao\n*Bowlers:*\nDev Patel"),
    ).toEqual(["Asha Rao", "Dev Patel"]);
  });
});
