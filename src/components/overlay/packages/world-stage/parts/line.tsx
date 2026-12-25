"use client";

/** A producer's words on one line: on a long stage over the bar's ribbon, or by itself where a lower third stands. */
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";
import type { LookParts } from "../../parts";
import { thirdAnchor } from "../../shared";
import { paintRibbon, RIBBON } from "../bar";
import { useMotion } from "../live";
import { Art, arched, enamel, lacquer, line, within, type Pen } from "../paint";
import { drawRose, runInk, smooth } from "../rose";
import s from "../stage.module.css";
import { useTheme, type Theme } from "../theme";
import { Under, type Size } from "./ground";
import { Grown } from "./letters";
import { Rose } from "./third";
import p from "./line.module.css";

const HIGH = { bar: 100, third: 88 } as const;

const paintStage = (g: Pen, { width, height, c }: Size & { c: Theme }): void => lacquer(g, arched(0, 0, width, height, { sag: 11, left: 24 }), [0, 0, width, height], c);

/** What it is about, on enamel at the stage's left end. */
function paintBadge(g: Pen, { width, height, c }: Size & { c: Theme }): void {
  const edge = new Path2D(`M0 0H${width}L${width - 20} ${height}H20Z`);
  within(g, edge, () => enamel(g, [0, 0, width, height], c, 0.55));
  line(g, new Path2D(`M${width} 0L${width - 20} ${height}`), "#ffffff", 2, 0.6);
}

/** Their middle lies this far under the stage. */
const UNDER = 150;

/** Petals that come out from under the stage and run out along the ribbon. */
function paintPetals(g: Pen, { lit, shade }: { lit: string; shade: string }): void {
  const ink = runInk(lit, shade);
  drawRose(g, {
    x: UNDER,
    y: 0,
    petals: 32,
    radius: 430,
    from: 1,
    edge: { width: 0.9, alpha: 0.7 },
    paint: ({ far, x }) => {
      const out = far - UNDER;
      if (x > 30 || out < -40 || out > 136) return null;
      return { ink, at: Math.min(1, Math.max(0, 0.14 + (0.8 * out) / 136)), more: 0.1, alpha: 1 - smooth(50, 150, out) * 0.88 };
    },
  });
}

export function Line({ label, badge, text, place, layout }: ComponentProps<LookParts["Line"]>) {
  const c = useTheme();
  const moves = useMotion();
  const ink = { lit: c.lit, shade: c.shade };
  const onBar = place === "bar";
  const top = onBar && layout === "top";
  const corner = !onBar && layout === "compact";
  const { left, bottom } = thirdAnchor(layout);
  const height = HIGH[place];
  const room = corner ? { left, width: 1168 } : { left: 0, width: 1920 };
  const most = corner ? 1168 : 1600;
  return (
    <section
      aria-label={label}
      className={cn(s.look, p.line, !moves && s.still)}
      style={onBar ? { top: (top ? RIBBON.above : 0) + RIBBON.y, height: RIBBON.height, ...room } : { bottom, height, ...room }}
    >
      {onBar && (
        <span className={p.ribbon}>
          <Art at={[0, -30, 1920, RIBBON.height + 80]} paint={paintOnRibbon} by={c} />
        </span>
      )}
      <div className={p.stage} style={{ height, maxWidth: most, marginTop: onBar ? -13 : 0 }}>
        {[false, true].map((turned) =>
          onBar ? (
            <span key={String(turned)} className={cn(p.petals, turned && p.turned)}>
              <Art at={[-160, -40, 200, 82]} paint={paintPetals} by={ink} />
            </span>
          ) : (
            <Rose key={String(turned)} x={turned ? "calc(100% - 26px)" : 26} y={height / 2} {...ink} size={0.6} keep={[corner ? 46 : 240, 60, height / 2 - 16]} turned={turned} />
          ),
        )}
        <Under className={p.ground} paint={paintStage} by={{ c }} out={30} />
        {badge && (
          <span className={p.badge}>
            <Under paint={paintBadge} by={{ c }} />
            <Grown forms={badge} max={28} min={22} />
          </span>
        )}
        <Grown forms={text} max={46} min={26} lit className={p.words} />
      </div>
    </section>
  );
}

/** The bar's own, which is painted where the bar stands. */
function paintOnRibbon(g: Pen, c: Theme): void {
  g.translate(0, -RIBBON.y);
  paintRibbon(g, c);
}
