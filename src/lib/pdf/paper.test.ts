// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Paper, type Piece, type Words } from "./paper";
import { grid } from "./parts";

vi.mock("server-only", () => ({}));

function drawn(words: Words, width: number, look = {}): { pieces: Piece[]; paper: Paper } {
  const paper = new Paper("Test");
  paper.nextPage();
  paper.text(words, look)(width).draw(28, 28);
  return { pieces: paper.pieces, paper };
}
const lines = (words: Words, width = 500, look = {}) => drawn(words, width, look).pieces.map((p) => p.words);

describe("words on paper", () => {
  it("go on in the next line, as high as was measured, and none is cut", () => {
    const paper = new Paper("Test");
    paper.nextPage();
    const box = paper.text("c Krishnamoorthy Venkatasubramanian b Mohammed Abdul Rahman", { size: 7 })(101);
    box.draw(28, 28);
    expect(paper.pieces.map((p) => p.words)).toEqual(["c Krishnamoorthy", "Venkatasubramanian b", "Mohammed Abdul Rahman"]);
    expect(box.h).toBeCloseTo(3 * 7 * 1.25);
    for (const p of paper.pieces) expect(p.x + p.w).toBeLessThanOrEqual(28 + 101);
  });

  it("stay together where they are tied, as long as a line holds them", () => {
    expect(lines("I\u00a0Verma\u00a013\u00a0(8), N\u00a0Rao\u00a022\u00a0(19)", 60, { size: 7 })).toEqual(["I Verma 13 (8),", "N Rao 22 (19)"]);
    expect(lines("Venkatasubramanian\u00a013\u00a0(8)", 72, { size: 7 })).toEqual(["Venkatasubramanian", "13 (8)"]);
  });

  it("do not begin a line with the dot between two facts", () => {
    // As wide as the first two of them: the dot after them has no room.
    const width = new Paper("Test").widthOf("Batter · Marquee") + 0.1;
    expect(lines("Batter · Marquee · Bid", width)).toEqual(["Batter ·", "Marquee · Bid"]);
    expect(lines(["Batter · Marquee", " · Bid"], width)).toEqual(["Batter ·", "Marquee · Bid"]);
  });

  it("are parted between letters only when one is longer than the line", () => {
    const parts = lines("Venkatasubramanian", 40);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("")).toBe("Venkatasubramanian");
  });

  it("are parted there too when a dot comes after them: a map's link as the ground, one long category", () => {
    const link = `https://www.google.com/maps/place/${"x".repeat(90)}`;
    const parts = lines([link, " · T20"], 300);
    expect(parts.join("")).toBe(`${link} · T20`);
    expect(parts.at(-1)).toContain(" · T20");
    expect(lines("Batsman/Bowler/Allrounder · Placed", 60).join(" ")).toContain("· Placed");
    expect(new Paper("Test").widthOf([link, " · T20"])).toBeGreaterThan(300);
  });

  it("are shaped once however often they are measured, in scripts pdfkit does not remember", () => {
    const paper = new Paper("Test");
    paper.nextPage();
    // Only now does the document open that font, and the next line is written with it.
    paper.widthOf("है");
    const { font } = (paper as unknown as { doc: { _font: { font: { layout(text: string): unknown } } } }).doc._font;
    const shaped = vi.spyOn(font, "layout");
    for (const size of [7, 18, 7]) paper.text("इशान वर्मा", { size })(300).draw(28, 28);
    const said = shaped.mock.calls.map(([text]) => text);
    expect(said.length).toBeGreaterThan(0);
    expect(new Set(said).size).toBe(said.length);
    expect(paper.widthOf("इशान", { size: 18 })).toBeCloseTo(2 * paper.widthOf("इशान", { size: 9 }), 5);
  });

  it("from right to left are shaped as a whole: by words the first one would stand on the left", () => {
    const paper = new Paper("Test");
    paper.nextPage();
    paper.widthOf("خان");
    const { font } = (paper as unknown as { doc: { _font: { font: { layout(text: string): unknown } } } }).doc._font;
    const shaped = vi.spyOn(font, "layout");
    paper.text("شاہین خان")(300).draw(28, 28);
    expect(shaped.mock.calls.at(-1)![0]).toBe("شاہین خان");
  });

  it("follow each other without a space where there is none", () => {
    const [piece] = drawn([{ text: "178", size: 16 }, "/5", " (20.0)"], 200).pieces;
    expect(piece!.words).toBe("178/5 (20.0)");
    const paper = new Paper("Test");
    expect(paper.widthOf([{ text: "178" }, "/5"])).toBeCloseTo(paper.widthOf("178/5"), 0);
  });

  it("are in lines as high with a rupee sign as without, and higher only for letters with marks over and under them", () => {
    const high = (words: string) => new Paper("Test").text(words)(500).h;
    expect(high("₹12,50,000")).toBe(high("12,50,000"));
    expect(high("इशान वर्मा")).toBeGreaterThan(high("Ishan Verma"));
  });

  it("end where the figures over them end", () => {
    const ends = ["7", "178", "1,111"].map((t) => drawn(t, 60, { align: "right" }).pieces[0]!).map((p) => p.x + p.w);
    for (const end of ends) expect(end).toBeCloseTo(88);
  });
});

describe("the columns of a table", () => {
  it("are so wide, share what is left, or have both", () => {
    const paper = new Paper("Test");
    paper.nextPage();
    const rooms = (columns: Parameters<typeof grid>[1]) => {
      paper.pieces.length = 0;
      grid(paper, columns)(columns.map(() => "1"))(100 + 2 * 7 + 2 * 6).draw(0, 0);
      return paper.pieces.map((p) => Math.round(p.room.w));
    };
    expect(rooms([{ w: 20 }, {}, { share: 3 }])).toEqual([20, 20, 60]);
    expect(rooms([{ w: 20 }, { w: 10, share: 1 }, { w: 30, share: 1 }])).toEqual([20, 30, 50]);
    expect(rooms([{ w: 20 }, { w: 10 }, { w: 30 }])).toEqual([20, 10, 30]);
  });
});

describe("letters", () => {
  const files = (words: string) => [...drawn(words, 500).paper.fonts.read].map((f) => f.split("_")[0]);

  it("of other scripts are there, and their fonts are read only for them", () => {
    expect(files("Zoë D'Souza, 20\u00a0ov · 3–1")).toEqual(["Urbanist"]);
    expect(files("इशान वर्मा")).toContain("NotoSansDevanagari");
    expect(lines("इशान वर्मा v Mill Owls")).toEqual(["इशान वर्मा v Mill Owls"]);
    expect(lines("ક્રિષ્ના પટેલ")).toEqual(["ક્રિષ્ના પટેલ"]);
    expect(lines("கார்த்திக்")).toEqual(["கார்த்திக்"]);
    expect(lines("₹50,000")).toEqual(["₹50,000"]);
  });

  it.each([
    ["Bengali", "রহিম শেখ"], ["Gurmukhi", "ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ"], ["Telugu", "రవి కృష్ణ"], ["Kannada", "ರವಿ ಕೃಷ್ಣ"],
    ["Malayalam", "രവി കൃഷ്ണൻ"], ["Oriya", "ରବି କୃଷ୍ଣ"], ["Sinhala", "රවි ක්‍රිෂ්ණ"], ["Arabic", "روی کرشنا"],
  ])("of %s are there as well", (script, name) => {
    expect(lines(name)).toEqual([name]);
    expect(files(name).join(" ")).toContain(script);
  });

  it("with a stroke or an accent no font has lose that, and stay letters", () => {
    expect(lines("Łukasz Đorđe Şükrü")).toEqual(["Lukasz Dorde Şükrü"]);
    expect(lines("Nguyễn Hồng Ơn")).toEqual(["Nguyen Hong On"]);
  });

  it("no font has leave no gap when they are emojis", () => {
    expect(lines("Ravi 🏏 Chauhan 👨‍👩‍👧❤️")).toEqual(["Ravi Chauhan"]);
    expect(lines("🏏Ravi")).toEqual(["Ravi"]);
  });

  it("of fancy make are written plain, and a name is never nothing", () => {
    expect(lines("𝓡𝓪𝓿𝓲 𝐂𝐡𝐚𝐮𝐡𝐚𝐧")).toEqual(["Ravi Chauhan"]);
    expect(lines("山田")).toEqual(["??"]);
  });
});
