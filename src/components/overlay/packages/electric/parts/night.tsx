/** The night behind all that fills the picture. The camera stays there, very dark, so that one still feels the ground. */

import { el, paint, type Paint } from "../colour";
import { Art, Band, Glow, Lean, ref, Stops, useArtId } from "../material";
import css from "./parts.module.css";

const LAMPS: ReadonlyArray<[x: number, width: number, opacity: number, foot?: number]> = [
  [-120, 330, 0.16], [330, 120, 0.12], [1030, 420, 0.16], [1500, 90, 0.2], [1640, 260, 0.16],
  // And fine ones, that end higher up.
  [246, 3, 0.55, 800], [262, 1.4, 0.4, 800], [1004, 2, 0.35, 800], [1478, 3, 0.6, 800], [1610, 1.6, 0.45, 800], [1925, 3, 0.4, 800],
];

export function Night({ side }: { side: Paint }) {
  const id = useArtId();
  const own = paint(side)("glow");
  const all = { x1: 0, x2: 1920, y1: 0, y2: 1080 };
  return (
    <div aria-hidden="true" className={css.night}>
      <Art width={1920} height={1080}>
        <linearGradient id={id} x1={0} y1={0} x2={1} y2={0.83}>
          <Stops list={[[0, el("n0"), 0.9], [0.45, el("n1"), 0.9], [1, el("n2"), 0.87]]} />
        </linearGradient>
        <rect width={1920} height={1080} fill={ref(id)} />
        <Glow cx={1180} cy={-60} rx={1150} ry={640} stops={[[0, el("vio"), 0.5], [0.55, el("vio"), 0.16], [1, el("vio"), 0]]} />
        <Glow cx={120} cy={1120} rx={900} ry={460} stops={[[0, own, 0.26], [0.55, own, 0.08], [1, own, 0]]} />
        <Glow cx={1860} cy={1040} rx={820} ry={520} stops={[[0, el("beam"), 0.2], [0.55, el("beam"), 0.06], [1, el("beam"), 0]]} />
        <Lean mid={540}>
          {LAMPS.map(([x, width, a, foot = 1090]) => (
            <Band key={x} x1={x} x2={x + width} y1={-10} y2={foot} stops={[[0, el("beam"), a], [0.7, el("beam"), a * 0.25], [1, el("beam"), 0]]} />
          ))}
        </Lean>
        <Band {...all} stops={[[0, "#02000f", 0.1], [0.6, "#02000f", 0], [1, "#02000f", 0.5]]} />
      </Art>
      <i className={css.grain} />
    </div>
  );
}
