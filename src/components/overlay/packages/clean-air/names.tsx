import { teamForms } from "../shared";
import css from "./names.module.css";
import { Narrow } from "./narrow";

/** What many clubs have at the end of their name, and nobody calls them by. */
const COMMON = /^(cricket|club|cc|sc|xi|eleven|team|academy|association|sports?|recreation|gymkhana)$/i;

/**
 * A side's name on two lines, one of them large: "Riverside" over RANGERS,
 * WESTFIELD over "Cricket Club". One word stands alone; a name that is long
 * either way is cut in the middle, both halves of a size (`large`: null).
 */
export function splitName(name: string): { lines: string[]; large: number | null } {
  const words = name.trim().split(/\s+/);
  const cut = (at: number) => [words.slice(0, at), words.slice(at)].map((w) => w.join(" ")).filter(Boolean);
  let at = words.length;
  while (at > 1 && COMMON.test(words[at - 1]!)) at--;
  const common = at < words.length;
  const lines = cut(common ? at : at - 1);
  const large = common ? 0 : lines.length - 1;
  if (words.length < 2 || (lines[large]!.length < 15 && name.length < 28)) return { lines, large };
  const uneven = (i: number) => Math.abs(cut(i)[0]!.length - cut(i)[1]!.length);
  const middle = words.slice(1).reduce((best, _, i) => (uneven(i + 1) < uneven(best) ? i + 1 : best), 1);
  return { lines: cut(middle), large: null };
}

/** `size`: of the large line's letters. */
export function TeamName({ name, code, size, align = "left" }: { name: string; code: string; size: number; align?: "left" | "center" | "right" }) {
  const { lines, large } = splitName(name || code);
  return (
    <span className={css.name} style={{ textAlign: align }}>
      {lines.map((text, i) => {
        const letters = large === null ? size * 0.68 : i === large ? size : size * 0.54;
        return <Narrow key={i} forms={lines.length > 1 ? text : teamForms(name, code)} size={letters} least={Math.max(19, letters * 0.62)} wide={100} narrow={76} className={large === null || i === large ? css.large : css.small} />;
      })}
    </span>
  );
}
