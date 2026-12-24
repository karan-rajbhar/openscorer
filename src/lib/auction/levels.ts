/**
 * How much a bid adds, level by level as it is typed: for the website's form
 * and the app's. `cleanRules` only knows the levels as numbers.
 */

import { typedAmount } from "./format";
import { bidLadder } from "./rules";

/** From `from` upwards a bid adds `step`, both as they were typed. */
export interface TypedLevel {
  from: string;
  step: string;
}

/**
 * Three levels from one step, the way IPL steps grow: the step, twice it
 * from five base prices, five times it from fifteen.
 */
export function levelsFrom(
  step: number | null,
  base: number | null,
): TypedLevel[] {
  const first = step || 100;
  const start = base || first * 2;
  return [
    { from: "0", step: String(first) },
    { from: String(start * 5), step: String(first * 2) },
    { from: String(start * 15), step: String(first * 5) },
  ];
}

/** One more level: from twice as high as the last, by twice as much. */
export function nextLevel(
  levels: readonly TypedLevel[],
  base: number | null,
): TypedLevel {
  const last = levels.at(-1);
  const from = typedAmount(last?.from ?? "") ?? 0;
  const step = typedAmount(last?.step ?? "") || 100;
  return {
    from: String(from === 0 ? (base || step) * 5 : from * 2),
    step: String(step * 2),
  };
}

/**
 * A mistake in the order of the levels, which `cleanRules` would quietly
 * sort: each must start above the one before it. Keyed as its field.
 */
export function levelMistake(
  levels: readonly TypedLevel[],
): { field: string; message: string } | null {
  for (let i = 1; i < levels.length; i++) {
    const from = typedAmount(levels[i]!.from);
    // A level before with no start yet is its own mistake (cleanRules').
    const before = i === 1 ? 0 : typedAmount(levels[i - 1]!.from);
    if (from !== null && before !== null && from <= before) {
      return {
        field: `increments.${i}.from`,
        message:
          i === 1
            ? "Must be more than 0"
            : `Must be more than ${before.toLocaleString("en-IN")}, where the level before starts`,
      };
    }
  }
  return null;
}

/**
 * The bids one gets with these levels, from `base` (`bidLadder`); null while
 * something typed is no amount yet.
 */
export function typedLadder(
  levels: readonly TypedLevel[],
  base: number | null,
): Array<number | null> | null {
  const increments = levels.map(({ from, step }) => ({
    from: typedAmount(from) ?? -1,
    step: typedAmount(step) ?? 0,
  }));
  const whole = increments.every(({ from, step }) => from >= 0 && step > 0);
  return base && whole && !levelMistake(levels)
    ? bidLadder({ increments }, base)
    : null;
}
