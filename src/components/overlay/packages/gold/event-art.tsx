"use client";

/** What the event cards and the opener are drawn with: panes with an enamel end, a photo in the cut, light and dust. */

import { memo } from "react";
import type { PersonMark, SideNo } from "../parts";
import { g, inkOf } from "./colours";
import { Art, enamel, glass, slab, SPOT, type Pen } from "./draw";

/**
 * Glass between two cuts. From `x0` to `field`, where it has one, it is a
 * side's enamel, which ends hard and in thinner and thinner blades. From
 * `second` down the glass is darker, under a thin edge of gold: a second line.
 */
export const pane = (pen: Pen, side: SideNo | null, x0: number, x1: number, y0: number, y1: number, field = x0, second?: number) => {
  const m = (y0 + y1) / 2;
  const all = slab(x0, x1, y0, y1, m);
  const ink = inkOf(side);
  return (
    <>
      <path d={slab(x0, x1, y0 + 12, y1 + 12, m + 12)} opacity={0.5} filter={pen.soft(13)} />
      {pen.double(x0, y0, y1, -1, { w: 3.4, gap: 3.8, hair: 1.4 })}
      {pen.double(x1, y0, y1, 1, { w: 3.4, gap: 3.8, hair: 1.4 })}
      <path d={slab(x0 - 1, x1 + 1, y0 - 1.6, y1 + 1.6, m)} fill={g("gap")} />
      {glass(pen, all, y0, y1)}
      <path d={slab(x1 - 330, x1 - 210, y0, y1, m)} fill={g("lit")} opacity={0.05} />
      <path d={slab(x1 - 188, x1 - 166, y0, y1, m)} fill={g("lit")} opacity={0.05} />
      {second && (
        <>
          <path d={slab(field, x1, second, y1, m)} fill={pen.down(second, y1, [[0, g("well-0")], [0.3, g("well-0")], [1, g("well-1")]])} />
          <path d={slab(field, x1, second, second + 1.6, m)} fill={pen.keel(field, x1, [0.24, 0.7])} />
        </>
      )}
      {field > x0 && (
        <>
          <path d={slab(x0, field + 4, y0, y1, m)} fill={g("gap")} />
          {enamel(pen, side, x0, field, y0, y1, m)}
          {[[10, 7], [23, 4.4], [33.5, 2.4]].map(([from, w]) => (
            <path key={from} d={slab(field + from!, field + from! + w!, y0, y1, m)} fill={ink("glow")} />
          ))}
        </>
      )}
      <path d={slab(x0, x1, y0, y0 + 1.8, m)} fill={pen.over(x0, x1, [[0, "#fff", 0.8], [0.2, g("lit"), 0.55], [0.45, "#fff"], [0.7, g("lit"), 0.5], [1, "#fff", 0.75]])} />
      <ellipse cx={(x0 + x1) / 2} cy={y0 + 0.9} rx={110} ry={2.6} fill={pen.spot(SPOT)} />
      <path d={slab(x0, x1, y1 - 2.4, y1, m)} fill={pen.keel(x0, x1, [0.3, 0.74])} />
    </>
  );
};

/**
 * Somebody's photo in the cut. It is a square with any ground, placed by them
 * for the circle in its middle: that stays free, and the square melts into
 * the side's enamel at its edges and its foot. Without one only that is
 * there. `cold`: they are out.
 */
export const Photo = memo(function Photo({ person, x0, x1, y0, y1, cold = false, onError }: { person: PersonMark; x0: number; x1: number; y0: number; y1: number; cold?: boolean; onError: () => void }) {
  const m = (y0 + y1) / 2;
  const d = slab(x0, x1, y0, y1, m);
  const size = Math.max(y1 - y0, (x1 - x0) * 1.36);
  const [x, y] = [(x0 + x1) / 2 - size / 2, y0 + Math.min(0, (y1 - y0 - size) * 0.35)];
  const steel = [[0, g("steel-2")], [0.4, g("steel-3")], [1, g("gap")]] as const;
  return (
    <Art box={[x0 - 240, y0 - 40, x1 - x0 + 480, y1 - y0 + 100]}>
      {(pen) => (
        <>
          <path d={slab(x0, x1, y0 + 10, y1 + 10, m + 10)} opacity={0.55} filter={pen.soft(12)} />
          {pen.double(x0, y0, y1, -1, { w: 3.8, gap: 4, hair: 1.6, fill: pen.gold(y0, y1) })}
          {pen.double(x1, y0, y1, 1, { w: 3.8, gap: 4, hair: 1.6, fill: pen.gold(y0, y1) })}
          <path d={slab(x0 - 1, x1 + 1, y0 - 1.6, y1 + 1.6, m)} fill={g("gap")} />
          <g clipPath={pen.clip(d)}>
            {cold ? <path d={d} fill={pen.down(y0, y1, steel)} /> : enamel(pen, person.side, x0, x1, y0, y1, m)}
            {person.photo && (
              <g mask={pen.fade("over", x, y, size, [[0, "#000"], [0.16, "#fff"], [0.84, "#fff"], [1, "#000"]])}>
                <g mask={pen.fade("down", x, y, size, [[0, "#fff"], [0.7, "#fff"], [1, cold ? "#222" : "#000"]])}>
                  <image href={person.photo} x={x} y={y} width={size} height={size} preserveAspectRatio="xMidYMid slice" filter={cold ? pen.cold() : undefined} onError={onError} />
                </g>
              </g>
            )}
            {cold && <path d={d} fill={pen.down(y0, y1, [[0, g("gap"), 0], [0.66, g("gap"), 0], [1, g("gap"), 0.85]])} />}
          </g>
          <path d={slab(x0, x1, y0, y0 + 2, m)} fill={pen.over(x0, x1, [[0, "#fff", 0.6], [0.4, "#fff"], [1, "#fff", 0.5]])} />
        </>
      )}
    </Art>
  );
});

/** The picture gets darker behind the word and stays as it is at its edges and under the bar. */
export const Veil = memo(function Veil({ deep }: { deep: number }) {
  return (
    <Art box={[0, 0, 1920, 1080]}>
      {(pen) => <ellipse cx={980} cy={430} rx={1330} ry={500} fill={pen.spot([[0, g("gap"), deep], [0.42, g("gap"), deep * 0.94], [0.7, g("gap"), deep * 0.6], [0.88, g("gap"), deep * 0.2], [1, g("gap"), 0]])} />}
    </Art>
  );
});

/** Flecks in the light, all of them along the cut; always the same ones. */
const FLECKS = (() => {
  let seed = 11;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 56 }, (_, i) => ({ x: 520 + next() * 1380, y: 40 + next() * 820, h: 5 + next() ** 3 * 34, w: 1.6 + next() * 3.4, tone: i % 3, alpha: 0.3 + next() * 0.65 }));
})();
export const Dust = memo(function Dust({ steel = false }: { steel?: boolean }) {
  const tones = steel ? ["#fff", g("steel-0"), g("steel-1")] : [g("metal-0"), g("metal-1"), g("metal-4")];
  return (
    <Art box={[480, 0, 1440, 930]}>
      {() =>
        FLECKS.map(({ x, y, h, w, tone, alpha }) => <path key={x} d={slab(x, x + w, y, y + h, y)} fill={tones[tone]} opacity={Math.round(alpha * 100) / 100} />)
      }
    </Art>
  );
});
