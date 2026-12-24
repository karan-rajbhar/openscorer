import "server-only";
import type { Columns } from "./flow";
import { INK } from "./ink";
import type { Block, Paper } from "./paper";
import { brandMark, crest, qrCode, quiet, row, stack, type Side } from "./parts";

export interface Head {
  /** What this paper is: "Match report". */
  kind: string;
  title: string;
  /** Whose crest stands before the title. */
  side?: Side;
  /** A line each; an empty one is left out. */
  facts: readonly string[];
  /** Its page on the site: what the code opens. */
  url: string;
  /** What the code is good for, under it. */
  scan: string;
}

/** How every report begins: the brand and the page it comes from, what it is about, and the code beside them. */
export function masthead(paper: Paper, { kind, title, side, facts, url, scan }: Head): Columns {
  const name = paper.text(title, { size: 18, weight: "bold" });
  const about = stack([
    brand(paper, kind, url),
    side ? row([[crest(paper, side, 26), 26], [name]], 9) : name,
    stack(facts.filter(Boolean).map((fact) => paper.text(quiet(fact, 8.5))), 1),
  ], 7);
  return {
    columns: [[about], [qrCode(paper, url), paper.text(quiet(scan, 6.5), { align: "center" })]],
    shares: [455, 70],
  };
}

/** Mark and name as on the site's bar, what this paper is, and where on the site it lives. */
function brand(paper: Paper, label: string, url: string): Block {
  const look = { size: 12.5, weight: "bold" } as const;
  const address = { text: url.replace(/^https:\/\//, ""), size: 6.5, colour: INK.link };
  return (w) => {
    const name = paper.text("OpenScorer", look)(w);
    const said = paper.text(quiet(label, 8))(w);
    const own = paper.widthOf(address) + 0.1;
    const at = paper.text(address)(own);
    return {
      h: 20,
      base: 0,
      draw: (x, y) => {
        brandMark(paper, x, y, 20);
        const top = y + (20 - name.h) / 2;
        const end = x + 27 + paper.widthOf("OpenScorer", look);
        name.draw(x + 27, top);
        paper.dot([end + 3, top + name.base - 1.6], 1.6, INK.live);
        said.draw(end + 12, top + name.base - said.base);
        at.draw(x + w - own, top + name.base - at.base);
        paper.link({ x: x + w - own, y: top, w: own, h: name.h }, url);
      },
    };
  };
}
