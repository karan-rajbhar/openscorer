/** The numbers along a chart's two axes (the site's charts and the app's). */

/** "Nice" upper bound and evenly spaced ticks for a value axis. */
export function niceTicks(max: number, count = 4): number[] {
  const raw = Math.max(1, max) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step || step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/** Width one over label needs, so numbers never touch. */
const OVER_LABEL_PX = 18;

/**
 * The overs labelled on the axis. A bars chart passes the width of one
 * over's slot: when every label fits, every over is labelled.
 */
export function overTicks(maxOvers: number, slotW?: number): number[] {
  const step =
    slotW !== undefined && slotW >= OVER_LABEL_PX
      ? 1
      : maxOvers <= 10
        ? 1
        : maxOvers <= 20
          ? 2
          : maxOvers <= 50
            ? 5
            : 10;
  const out: number[] = [];
  for (let o = step; o <= maxOvers; o += step) out.push(o);
  return out;
}
