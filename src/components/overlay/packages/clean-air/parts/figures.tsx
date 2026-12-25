import css from "./figures.module.css";

/** How wide what stands between the digits is, em. */
const CELL: Record<string, number> = { ".": 0.22, ",": 0.23, "-": 0.42, "+": 0.62, "*": 0.34, "/": 0.34, "&": 0.8, " ": 0.24 };

/**
 * Figures that stand under each other: every digit in a cell of its own. (The
 * family has tabular ones, whose 1 has a foot.) `cell`: how wide, em.
 */
export function Figures({ text, cell = 0.645 }: { text: string; cell?: number }) {
  const middles: string[] = [];
  let at = 0;
  for (const c of text) {
    const wide = CELL[c] ?? cell;
    middles.push(`${(at + wide / 2).toFixed(3)}em`);
    at += wide;
  }
  return (
    <svg className={css.figures} style={{ width: `${at.toFixed(3)}em` }}>
      <text x={middles.join(" ")} y="1.01em">
        {text}
      </text>
    </svg>
  );
}

/** "c Ashby b Khan": the names in capitals, what happened quieter. "Not out" says all of it itself. */
export const Told = ({ text }: { text: string }) =>
  // A name in Hindi or Tamil has no capital to know it by.
  /\p{Lu}|\p{Lo}/u.test(text)
    ? text.split(" ").map((word, i) => (
        <span key={i} className={/^\(?\p{Ll}/u.test(word) ? css.quiet : css.name}>
          {i ? ` ${word}` : word}
        </span>
      ))
    : text;
