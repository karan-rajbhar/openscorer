import { describe, expect, it } from "vitest";
import { namesFrom, twiceIn, withoutContact } from "./names";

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

  it("are told apart from those that are there twice: they may be two people", () => {
    expect(twiceIn("1. Ravi (C)\nAsha Rao\n3. ravi\nDev, Ravi")).toEqual([
      "Ravi",
    ]);
    expect(twiceIn("Asha Rao\nDev")).toEqual([]);
  });

});

describe("what stands around a name in a chat", () => {
  it("falls away: numbers in brackets or boxes, ticks, stars", () => {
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

  it("falls away: stars and ticks, also between a name and what is said of it", () => {
    expect(
      namesFrom(
        "*Asha Rao* - Batsman\n_Dev Patel_ (C) - paid\nBala Iyer \u2714\ufe0f\nOla Reed \u2705 - Bowler\n*Chetan Shah:* Keeper\nAsh Rooks - *paid*\nIvo *Penn*\nUna Lark 7\ufe0f\u20e3\nEla D`Souza \ud83d\udc4d\ud83c\udffd",
      ),
    ).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
      "Ola Reed",
      "Chetan Shah",
      "Ash Rooks",
      "Ivo Penn",
      "Una Lark 7",
      "Ela D`Souza",
    ]);
  });

  it("is never carried onto a public page when it is a phone number", () => {
    expect(
      namesFrom(
        "Asha Rao 98765 43210\nDev Patel: +91-9876543210\n9876543210\nBala 2",
      ),
    ).toEqual(["Asha Rao", "Dev Patel", "Bala 2"]);
    expect(namesFrom("98765 43210 \u0930\u093e\u0935")).toEqual([
      "\u0930\u093e\u0935",
    ]);
  });

  it("is never carried there either when more is said after the phone number", () => {
    expect(
      namesFrom(
        "Asha Rao 98765 43210 - Bowler\nDev Patel - 9876543210 - paid\nBala Iyer 98765.43210\n4\tOla Reed\t+91 98765-43210\tBatsman\nRavi | 9876543210 | Pune",
      ),
    ).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
      "Ola Reed",
      "Ravi - Pune",
    ]);
  });

  it("falls away: the time and the sender of several messages copied together", () => {
    expect(
      namesFrom(
        "[24/12, 6:45 pm] Asha Rao: Dev Patel\n[6:46 pm, 24/12/2025] Ola Reed: 2. Bala Iyer",
      ),
    ).toEqual(["Dev Patel", "Bala Iyer"]);
    expect(
      namesFrom(
        "24-12-2025, 6:45 pm - Asha Rao: Dev Patel\n24.12.25, 18:46 - Ola Reed: 2. Bala Iyer",
      ),
    ).toEqual(["Dev Patel", "Bala Iyer"]);
    expect(
      namesFrom(
        "24/12/2025, 6:45 pm - Asha Rao: Dev Patel\n24/12/25, 18:46 - Ola Reed: 2. Bala Iyer",
      ),
    ).toEqual(["Dev Patel", "Bala Iyer"]);
    // Numbers in the same brackets: nobody has sent these.
    expect(
      namesFrom("[1] Asha Rao: Batsman\n[2] Dev Patel (C): 98765 43210"),
    ).toEqual(["Asha Rao", "Dev Patel"]);
  });

  it("falls away: what a team's list says of a player", () => {
    expect(
      namesFrom(
        "1. Asha Rao (C)\n2. Dev Patel (wk)\n3. Bala Iyer (C, WK) \u2705\n4. Ola Reed - All rounder\n5. Chetan Shah: Bowler - paid\n6. Ash Rooks [vc] - WK Batsman",
      ),
    ).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
      "Ola Reed",
      "Chetan Shah",
      "Ash Rooks",
    ]);
    expect(namesFrom("Asha Rao, Batsman\nDev Patel, Bowler")).toEqual([
      "Asha Rao",
      "Dev Patel",
    ]);
  });

  it("stays where it may tell two people apart, or is an initial", () => {
    expect(
      namesFrom("Ravi (Pune)\nRavi (Delhi)\nAman C\nPaidi Rao\nJean-C"),
    ).toEqual(["Ravi (Pune)", "Ravi (Delhi)", "Aman C", "Paidi Rao", "Jean-C"]);
  });

  it("is the number of the next one where a list is in one line", () => {
    expect(namesFrom("1. Asha Rao 2. Dev Patel 3)Bala Iyer")).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
    ]);
    expect(namesFrom("Bala 2")).toEqual(["Bala 2"]);
  });

  it("falls away: a mark that nobody sees", () => {
    expect(
      namesFrom("Asha Rao\nAsha\u200b Rao\n@\u2068Dev Patel\u2069"),
    ).toEqual(["Asha Rao", "Dev Patel"]);
  });

  it("is no name when it is a heading", () => {
    expect(
      namesFrom("Players list :-\nAsha Rao\n*Bowlers:*\nDev Patel"),
    ).toEqual(["Asha Rao", "Dev Patel"]);
  });
});

describe("what is private, in a pasted list", () => {
  // As people write it, copy it out of their contacts, or have it drawn.
  it.each([
    "9876543210",
    "+91-98765-43210",
    "(0987) 654.3210",
    "98765*43210",
    "98765_43210",
    "98765,43210",
    "98765\u201143210",
    "98765 \u2013 43210",
    "\u202a+91\u00a098765\u00a043210\u202c",
    "\u096f\u096e\u096d\u096c\u096b \u096a\u0969\u0968\u0967\u0966",
    [..."9876543210"].join("\ufe0f\u20e3") + "\ufe0f\u20e3",
  ])("is left out: the phone number %s", (phone) => {
    for (const line of [
      `Asha Rao ${phone}`,
      `Asha Rao, ${phone}`,
      `1. ${phone} Asha Rao`,
      `Asha Rao (${phone}) - Bowler`,
      `Asha Rao Ph: ${phone}`,
      `Asha Rao - Mobile no. ${phone}`,
      `Asha Rao\nPhone: ${phone}`,
    ]) {
      expect(namesFrom(line)).toEqual(["Asha Rao"]);
    }
  });

  it("leaves one space where it was, as the server has it in its answer", () => {
    expect(
      namesFrom("Asha Rao\tasha@example.com\tLions\nDev Patel https://a.example/dev Pune"),
    ).toEqual(["Asha Rao - Lions", "Dev Patel - Pune"]);
  });

  it("is left out: an email address and a link", () => {
    expect(
      namesFrom(
        "Asha Rao asha.r_7@example.co.in\nDev Patel <dev@example.com> - paid\nbala@example.com\nOla Reed https://example.com/players/ola?id=7\nwww.example.com\n@Chetan Shah",
      ),
    ).toEqual(["Asha Rao", "Dev Patel", "Ola Reed", "Chetan Shah"]);
  });
});

describe("what is private, in one name typed or pasted by itself", () => {
  it("is left out, and all else stays as it was typed", () => {
    expect(
      [
        "Ola Reed +91 98765 43210",
        "98765-43210 Ola Reed",
        "Ola Reed, ola@example.com",
        "Ola Reed (C)",
        "Penn, Ivo",
        "Una 2",
        "Ela \u2b50",
        "98765 43210",
      ].map(withoutContact),
    ).toEqual([
      "Ola Reed",
      "Ola Reed",
      "Ola Reed",
      "Ola Reed (C)",
      "Penn, Ivo",
      "Una 2",
      "Ela \u2b50",
      "",
    ]);
  });
});

it("one name is looked through at once, however long the text is", () => {
  const from = performance.now();
  expect(withoutContact(`Ola${"-".repeat(100_000)}Reed`)).toMatch(/^Ola-/);
  expect(performance.now() - from).toBeLessThan(1_000);
});

describe("the names in a table, or after what they are", () => {
  it("lose the columns that say what a player is", () => {
    expect(
      namesFrom(
        "1\tAsha Rao\tBatsman\n2\tDev Patel\tAll-rounder\tPaid\n3\tBala Iyer\t9876543210\tBowler\tYes\r\nOla\tReed",
      ),
    ).toEqual(["Asha Rao", "Dev Patel", "Bala Iyer", "Ola Reed"]);
  });

  it("lose what they are and a colon or a dash, and keep a first name like it", () => {
    expect(
      namesFrom(
        "Captain: Asha Rao\nVC - Dev Patel\n*WK:* Bala Iyer\n1. Name: Ola Reed\nC. Shah\nC-Jay Rooks\nPaid Rao",
      ),
    ).toEqual([
      "Asha Rao",
      "Dev Patel",
      "Bala Iyer",
      "Ola Reed",
      "C. Shah",
      "C-Jay Rooks",
      "Paid Rao",
    ]);
  });

  it("are found in a form", () => {
    expect(
      namesFrom(
        "Name: Asha Rao\nMobile: 98765 43210\nEmail id: asha@example.com\nRole: Batsman\n\nName - Dev Patel\nE-mail - <mailto:dev@example.com>\nRole - Bowler, keeper",
      ),
    ).toEqual(["Asha Rao", "Dev Patel"]);
  });
});
