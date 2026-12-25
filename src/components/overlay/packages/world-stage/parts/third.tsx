"use client";

/**
 * A lower third: somebody in the window, or a side's medallion, with the rose
 * behind their shoulders; the name on a plate of lacquer; under it one or two
 * steps, of enamel for what is now and of pearl for the rest.
 */
import { Children, createContext, isValidElement, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { ThirdProps } from "../../parts";
import { LOWER, thirdAnchor } from "../../shared";
import { Medallion } from "../emblems";
import { Lit, Name } from "../letters";
import { useMotion } from "../live";
import { Art, arched, box, clear, enamel, fill, gradient, lacquer, relief, SHADE, shadow, within, type Pen } from "../paint";
import s from "../stage.module.css";
import { useTheme, WICKET, type Theme } from "../theme";
import { paintBloom, Under, type Size } from "./ground";
import { Grown, Title } from "./letters";
import { Portrait } from "./marks";
import p from "./third.module.css";

const PLATE = 94;
/** A step: one alone, and each of two. */
const ONE = 64;
const TWO = (LOWER.height - PLATE) / 2;
/** How far a right end leans in, for each px down. */
const LEAN = 0.24;
/** At the least: the plate alone, with a step, with a row of many figures; at the most, which two steps have; to the right of the corner. */
const WIDTH = { alone: 800, step: 1000, many: 1160, most: 1330, corner: 1168 } as const;
/** A little deeper than in the bar: here small letters stand on its brightest place. */
const OUT = { ...WICKET, vivid2: "#c91936" };
/** Where the plate begins behind the window. */
const BEHIND = 150;

interface Place {
  height: number;
  /** How far its right end stands in from the plate's, and its left end where nothing stands before it. */
  inset: number;
  both: boolean;
  /** The second of two is quiet. */
  quiet: boolean;
  last: boolean;
  /** Figures in the row that has most of them: the other one stands on the same columns. */
  columns: number;
  /** For what stands in it, px. */
  room: number;
  c: Theme;
}

/** The step of a lower third a part stands on; null in a card. */
export const OnThird = createContext<Place | null>(null);

type StepBy = Pick<Place, "inset" | "both" | "last" | "c"> & { vivid: boolean };

function paintStep(g: Pen, { width, height, inset, both, last, vivid, c }: Size & StepBy): void {
  const down = height * LEAN;
  const start = both ? inset : 0;
  const edge = new Path2D(`M${start} 0H${width - inset}L${width - inset - down} ${height}H${both ? start + down : 0}Z`);
  shadow(g, edge, clear(SHADE, 0.55), 9, 7);
  within(g, edge, () => {
    if (vivid) enamel(g, [0, 0, width, height], c, 0.34);
    else {
      fill(g, box(0, 0, width, height), gradient(g, 0, 0, 0, height, "#ffffff 0%, #f6f8fc 45%, #dbe2ef 100%"));
      relief(g, [0, 0, width, height], { at: [0, -30], radius: 1500, petals: 60, alpha: 0.26, lit: "#ffffff", shade: c.silk });
    }
    // The shadow of what stands over it.
    fill(g, box(0, 0, width, 12), gradient(g, 0, 0, 0, 12, `${clear(SHADE, 0.38)} 0%, ${clear(SHADE, 0)} 100%`));
    if (!last || vivid) return;
    fill(g, box(0, height - 5, width, 1), "#ffffff");
    fill(g, box(0, height - 4, width, 4), gradient(g, 0, height - 4, 0, height, `${c.lacquer1} 0%, ${c.lacquer3} 100%`));
  });
}

/** What a part stands on in a lower third. */
export function Step({ at, vivid, className, children }: { at: Place; vivid: boolean; className?: string; children: ReactNode }) {
  const { inset, both, last, c } = at;
  return (
    <div className={cn(p.step, vivid ? p.vivid : p.pearl, both && p.both, last && p.last)} style={{ height: at.height }}>
      <Under paint={paintStep} by={{ inset, both, last, vivid, c }} out={26} />
      <div className={cn(p.onStep, className)}>{children}</div>
    </div>
  );
}

const paintPlate = (g: Pen, { width, height, both, c }: Size & { both: boolean; c: Theme }): void => {
  const lean = PLATE * LEAN;
  lacquer(g, arched(0, 0, width, height, { sag: 10, left: both ? lean : 0, right: lean }), [0, 0, width, height], c);
};

interface RoseBy {
  lit: string;
  shade: string;
  /** 1: behind somebody's shoulders. Smaller at the ends of a line. */
  size?: number;
  /** Px of the box round its middle in which its petals may stand. */
  keep: readonly [left: number, right: number, down: number];
}

/** More than half of it is behind the shoulders. None of its petals stands on the bar, or on the corner. */
const paintRose = (g: Pen, { keep, size = 1, ...ink }: RoseBy): void =>
  paintBloom(g, { ...ink, radius: 330 * size, petals: 28, seen: 84 * size, loose: 142 * size, to: 216 * size, fly: 12, keep: ({ x, y }) => x > -keep[0] && x < keep[1] && y < keep[2] });

export function Rose({ x, y, turned, ...by }: RoseBy & { x: number | string; y: number; turned?: boolean }) {
  return (
    <span className={cn(p.rose, turned && p.turned)} style={{ left: x, bottom: y }}>
      <Art at={[-240, -240, 480, 480]} paint={paintRose} by={by} />
    </span>
  );
}

/** How many figures (`items`) or balls (`tokens`) stand beside each other in what is on a step. */
const countOf = (row: ReactNode, what: "items" | "tokens"): number => (isValidElement<Partial<Record<typeof what, readonly unknown[]>>>(row) ? (row.props[what]?.length ?? 0) : 0);

export function Third({ label, layout, side: _, tone = "plain", eyebrow, title, figure, person, crest, children }: ThirdProps) {
  const theme = useTheme();
  const moves = useMotion();
  const c = tone === "wicket" ? { ...theme, ...OUT } : theme;
  const rows = Children.toArray(children);
  const height = rows.length > 1 ? TWO : ONE;
  const compact = layout === "compact";
  const both = !person && !crest;
  const body = PLATE + rows.length * height;
  const start = both ? 0 : BEHIND;
  /** Of the window over the plate, and the medallion's. */
  const [high, r] = [Math.max(body + 26, 188), Math.min(92, Math.max(66, body * 0.58))];
  const columns = Math.max(...rows.map((row) => countOf(row, "items")), 1);
  // As wide as its words want it, so that no end of it is empty.
  const [name = ""] = [title].flat();
  const beside = (both ? 120 : 240) + (person && crest ? 170 : 50) + (figure ? 80 + 36 * figure.value.length + 12 * (figure.note?.length ?? 0) : 0);
  const least = rows.length > 1 ? WIDTH.most : columns > 3 ? WIDTH.many : rows.length ? WIDTH.step : WIDTH.alone;
  const width = Math.min(compact ? WIDTH.corner : WIDTH.most, Math.max(least, beside + name.length * 29));
  const ink = { lit: theme.lit, shade: theme.shade };
  const { bottom, left } = thirdAnchor(layout);
  return (
    <section aria-label={label} data-tone={tone} className={cn(s.look, p.third, !moves && s.still)} style={{ bottom, left: compact ? left : (1920 - width) / 2, width }}>
      {both ? (
        <>
          <Rose x={40} y={body / 2} {...ink} size={0.82} keep={[compact ? 60 : 240, 80, body / 2 - 22]} />
          <Rose x={width - 40} y={body / 2} {...ink} size={0.82} keep={[compact ? 60 : 240, 80, body / 2 - 22]} turned />
        </>
      ) : (
        <Rose x={person ? 103 : 100} y={person ? high / 2 : body / 2} {...ink} keep={[compact ? 110 : 240, 240, (person ? high : body) / 2 - 26]} />
      )}
      <div className={p.stack} style={{ marginLeft: start }}>
        <div className={cn(p.plate, both && p.both)} style={{ height: PLATE }}>
          <Under paint={paintPlate} by={{ both, c }} out={30} />
          <span className={p.titles}>
            {eyebrow ? (
              <>
                {/* Too long: the side without the role. */}
                <Grown forms={[eyebrow, eyebrow.split(" · ")[0]!]} max={23} min={22} className={p.eyebrow} />
                <Name forms={title} max={51} min={28} lit className={p.title} />
              </>
            ) : (
              <Title forms={title} max={60} min={30} room={width - beside} />
            )}
          </span>
          {figure && (
            <span className={p.figure}>
              <Lit className={p.value}>{figure.value}</Lit>
              {figure.note && <small>{figure.note}</small>}
            </span>
          )}
          {person && crest && <span className={p.forCrest} />}
        </div>
        {rows.map((row, i) => (
          <OnThird.Provider
            key={i}
            value={{ height, inset: (PLATE + i * height) * LEAN + 1, both, quiet: i > 0, last: i === rows.length - 1, columns, room: width - (both ? 130 : 300), c }}
          >
            {row}
          </OnThird.Provider>
        ))}
      </div>
      {person ? <Portrait person={person} width={206} height={high} className={p.window} /> : crest && <Medallion x={100} y={body / 2} r={r} team={crest} className={p.emblem} />}
      {person && crest && <Medallion x={width - 108} y={31} r={64} team={crest} className={p.emblem} />}
    </section>
  );
}
