// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Paper, type Piece, type Words } from "./paper";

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

  it("are parted between letters only when one is longer than the line", () => {
    const parts = lines("Venkatasubramanian", 40);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("")).toBe("Venkatasubramanian");
  });

  it("follow each other without a space where there is none", () => {
    const [piece] = drawn([{ text: "178", size: 16 }, "/5", " (20.0)"], 200).pieces;
    expect(piece!.words).toBe("178/5 (20.0)");
    const paper = new Paper("Test");
    expect(paper.widthOf([{ text: "178" }, "/5"])).toBeCloseTo(paper.widthOf("178/5"), 0);
  });

  it("end where the figures over them end", () => {
    const ends = ["7", "178", "1,111"].map((t) => drawn(t, 60, { align: "right" }).pieces[0]!).map((p) => p.x + p.w);
    for (const end of ends) expect(end).toBeCloseTo(88);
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

  it("no font has leave no gap when they are emojis", () => {
    expect(lines("Ravi 🏏 Chauhan 👨‍👩‍👧❤️")).toEqual(["Ravi Chauhan"]);
    expect(lines("🏏Ravi")).toEqual(["Ravi"]);
  });

  it("of fancy make are written plain, and a name is never nothing", () => {
    expect(lines("𝓡𝓪𝓿𝓲 𝐂𝐡𝐚𝐮𝐡𝐚𝐧")).toEqual(["Ravi Chauhan"]);
    expect(lines("山田")).toEqual(["??"]);
  });
});
