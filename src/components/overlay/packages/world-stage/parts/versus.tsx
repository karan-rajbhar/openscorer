"use client";

/**
 * Two sides facing each other on a card: behind each medallion a sun of its
 * own colours, between them the plate, under them what each has made. Who won
 * has it on enamel.
 */
import { useCallback, useState, type ComponentProps, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { LookParts, VersusHalf } from "../../parts";
import type { SideColours } from "../../shared";
import { Medallion, useSide } from "../emblems";
import { Lit } from "../letters";
import { SideName } from "../opener";
import { box, fill, gradient, type Pen } from "../paint";
import { drawRose, foldInk, runInk, smooth } from "../rose";
import { inLight, useTheme, type Theme } from "../theme";
import { paintBand, paintHead, paintLacquerBand, Under, type Size } from "./ground";
import { Grown } from "./letters";
import v from "./versus.module.css";

/** Half the plate; where the medallions stand; how large they are. */
const HALF = 104;
const Y = 130;
const R = 106;

/** A sun of petals in both colours of a side, open upwards: under it stands the name. */
function paintSun(g: Pen, x: number, k: number, { main, trim }: SideColours): void {
  const inks = [main, trim].map((colour) => foldInk(inLight(colour, 0.28), inLight(colour, -0.32)));
  drawRose(g, {
    x,
    y: Y * k,
    petals: 26,
    radius: R * k * 5.4,
    to: 5,
    edge: { width: 1, alpha: 0.75 },
    veins: 2,
    paint: ({ ring, y }) => (y > (Y + 40) * k ? null : { ink: inks[ring % 2]!, alpha: [1, 1, 0.8, 0.5][ring]! }),
  });
}

function paintSuns(g: Pen, { width, height, k, c, one, two }: Size & { k: number; c: Theme; one: SideColours; two: SideColours }): void {
  const [mid, ink] = [width / 2, runInk(c.lit, c.shade)];
  const at = (mid - HALF) / 2;
  paintSun(g, at, k, one);
  paintSun(g, width - at, k, two);
  // Over the plate the look's own, as before the match.
  drawRose(g, {
    x: mid,
    y: 236 * k,
    petals: 32,
    radius: 610 * k,
    edge: { width: 1.1, alpha: 0.75 },
    veins: 2,
    paint: ({ far, y }) => (far > 212 * k || y > 262 * k ? null : { ink, at: Math.min(1, (0.86 * Math.max(0, far - 60 * k)) / (150 * k)), more: 0.1, alpha: 1 - smooth(130 * k, 220 * k, far) * 0.72 }),
  });
  // The light over all of it.
  g.globalCompositeOperation = "source-atop";
  fill(g, box(0, 0, width, height), gradient(g, 0, 0, 0, 250 * k, "#0b144638 0%, #0b144600 22%, #ffffff00 60%, #ffffff66 100%"));
}

function Half({ half, other, k }: { half: VersusHalf; other: VersusHalf; k: number }) {
  const c = useTheme();
  const { team, value, note, strong } = half;
  return (
    <div className={v.half}>
      <span className={v.crest}>
        <Medallion x={0} y={Y * k} r={R * k} team={team} className={v.lands} />
      </span>
      <SideName side={team} other={other.team} sizes={[38 * k, 76 * k]} className={v.name} />
      {value && (
        <span className={cn(v.made, strong && v.strong)}>
          <Under paint={strong ? paintBand : paintLacquerBand} by={{ wraps: 14, c }} out={12} className={v.band} />
          <Grown forms={value} max={Math.round(74 * k)} min={Math.round(34 * k)} className={v.value} />
          {note && <Grown forms={note} max={Math.max(23, Math.round(30 * k))} min={22} className={v.note} />}
        </span>
      )}
    </div>
  );
}

export function Versus({ left, right, middle = "v" }: ComponentProps<LookParts["Versus"]>) {
  const c = useTheme();
  const [one, two] = [useSide(left.team.no), useSide(right.team.no)];
  // With a table or a line under it, it is lower.
  const [low, setLow] = useState(false);
  const place = useCallback((el: HTMLDivElement | null) => {
    if (el) setLow(!!el.nextElementSibling);
  }, []);
  const k = low ? 0.68 : 1;
  const made = !!left.value || !!right.value;
  return (
    <div ref={place} className={cn(v.versus, made && v.scored)} style={{ "--k": k } as CSSProperties}>
      <Under className={v.suns} paint={paintSuns} by={{ k, c, one, two }} />
      <Half half={left} other={right} k={k} />
      <span className={v.plate}>
        <Under paint={paintHead} by={{ c }} out={30} />
        <Lit className={v.middle}>{middle}</Lit>
      </span>
      <Half half={right} other={left} k={k} />
    </div>
  );
}
