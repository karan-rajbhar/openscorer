import "server-only";
import { join } from "node:path";

export type Weight = "medium" | "semibold" | "bold";

/** Read from the disk at run time: `next.config.mjs` takes the folder along into the build. */
const FOLDER = join(process.cwd(), "src/lib/pdf/fonts");

const URBANIST: Record<Weight, string> = {
  medium: "Urbanist_500Medium.ttf",
  semibold: "Urbanist_600SemiBold.ttf",
  bold: "Urbanist_700Bold.ttf",
};

/** The letters Urbanist has not, each with the file that has them. Another script is one line and its file. */
const SCRIPTS: readonly (readonly [RegExp, string])[] = [
  [/[\p{scx=Devanagari}₹]/u, "NotoSansDevanagari_500Medium.ttf"],
  [/\p{scx=Gujarati}/u, "NotoSansGujarati_500Medium.ttf"],
  [/\p{scx=Tamil}/u, "NotoSansTamil_500Medium.ttf"],
  [/\p{scx=Bengali}/u, "NotoSansBengali_400Regular.ttf"],
  [/\p{scx=Gurmukhi}/u, "NotoSansGurmukhi_400Regular.ttf"],
  [/\p{scx=Telugu}/u, "NotoSansTelugu_400Regular.ttf"],
  [/\p{scx=Kannada}/u, "NotoSansKannada_400Regular.ttf"],
  [/\p{scx=Malayalam}/u, "NotoSansMalayalam_400Regular.ttf"],
  [/\p{scx=Oriya}/u, "NotoSansOriya_400Regular.ttf"],
  [/\p{scx=Sinhala}/u, "NotoSansSinhala_400Regular.ttf"],
  // Urdu.
  [/\p{scx=Arabic}/u, "NotoNaskhArabic_400Regular.ttf"],
];

/** Letters with a stroke, which no normal form takes off. */
const STROKED: Record<string, string> = { Ł: "L", ł: "l", Đ: "D", đ: "d", Ħ: "H", ħ: "h" };

/** Marks, and what joins or parts two letters: they go with the letter before them. */
const FOLLOWS = /[\p{M}\u200c\u200d]/u;

/** Letters in a row that one font has. */
export interface Lettering { text: string; font: string }

/** How far letters reach over and under the line they stand on, for each point of size. */
export interface Reach { up: number; down: number }

export const isUrbanist = (font: string) => Object.values(URBANIST).includes(font);

export const reachOf = (font: string): Reach => (isUrbanist(font) ? { up: 0.74, down: 0.21 } : { up: 0.9, down: 0.41 });

/** What pdfkit keeps of a font it has opened: its types leave it out. */
interface Opened {
  font: { hasGlyphForCodePoint(code: number): boolean };
  layout(text: string): unknown;
  /** The same, remembered by the text. */
  layoutCached(text: string): unknown;
}

/** The fonts of one document. A file is read when the first letter needs it: most reports need none but Urbanist. */
export class Fonts {
  /** Which files were read. */
  readonly read = new Set<string>();
  private readonly known = new Map<string, boolean>();

  constructor(private readonly doc: PDFKit.PDFDocument) {}

  /** Makes `font` the one the document writes and measures with. */
  use(font: string, size: number): void {
    this.doc.font(join(FOLDER, font)).fontSize(size);
    if (this.read.has(font)) return;
    this.read.add(font);
    // By itself pdfkit takes the words one by one. From right to left they would stand in the wrong order.
    const opened = this.opened();
    if (!isUrbanist(font)) opened.layout = (text) => opened.layoutCached(text);
  }

  private opened(): Opened {
    return (this.doc as unknown as { _font: Opened })._font;
  }

  /** `text` in runs, each in the first font that has its letters. */
  runsOf(text: string, weight: Weight): Lettering[] {
    const own = URBANIST[weight];
    if (/^[ -~]+$/.test(text)) return [{ text, font: own }];
    const runs: Lettering[] = [];
    for (const letter of this.writable(text, own)) {
      const last = runs.at(-1);
      const font = !FOLLOWS.test(letter) ? this.fontOf(letter, own) : last && this.has(last.font, letter) ? last.font : undefined;
      if (last && font === last.font) last.text += letter;
      else if (font) runs.push({ text: letter, font });
    }
    return runs;
  }

  /**
   * In letters there is a font for: one of fancy make (𝓡) in its plain form,
   * one with an accent or a stroke no font has without it (ễ, Ł), any other
   * as "?", so that a name is never nothing. Any other sign no font has (an
   * emoji) is left out.
   */
  private writable(text: string, own: string): string {
    return Array.from(text.normalize("NFC"), (letter) => {
      if (FOLLOWS.test(letter) || this.fontOf(letter, own)) return letter;
      const plainer = [letter.normalize("NFKC"), letter.normalize("NFD").replace(/\p{M}/gu, ""), STROKED[letter] ?? ""];
      const plain = plainer.find((text) => text && Array.from(text).every((l) => this.fontOf(l, own)));
      return plain ?? (/\p{L}/u.test(letter) ? "?" : "");
    }).join("");
  }

  private fontOf(letter: string, own: string): string | undefined {
    if (this.has(own, letter)) return own;
    return SCRIPTS.find(([script, file]) => script.test(letter) && this.has(file, letter))?.[1];
  }

  private has(font: string, letter: string): boolean {
    const key = font + letter;
    let has = this.known.get(key);
    if (has === undefined) {
      this.use(font, 1);
      has = this.opened().font.hasGlyphForCodePoint(letter.codePointAt(0)!);
      this.known.set(key, has);
    }
    return has;
  }
}
