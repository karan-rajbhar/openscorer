"use client";

/** A strong line in a card. With a crest it names the side of the list under it, in their colour; else it is what matters, on enamel. */
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";
import type { LookParts } from "../../parts";
import { Medallion, useSide } from "../emblems";
import { Name } from "../letters";
import { arched, clear, enamel, fill, gradient, line, metal, relief, SHADE, shadow, within, type Pen } from "../paint";
import { inLightFor, lettersOn, useTheme, type Theme } from "../theme";
import { Under, type Size } from "./ground";
import { Grown } from "./letters";
import l from "./lines.module.css";

function paintBanner(g: Pen, { width, height, c, main, letters }: Size & { c: Theme; main: string | null; letters: string }): void {
  const edge = arched(0, 0, width, height, { sag: 5, left: 12 });
  shadow(g, edge(0), clear(SHADE, 0.5), 5, 5);
  fill(g, edge(0), metal(g, 0, height));
  within(g, edge(2.4), () => {
    if (!main) return enamel(g, [0, -4, width, height + 8], c, 0.5);
    fill(g, edge(2.4), gradient(g, 0, 0, 0, height, `${inLightFor(main, 0.22, letters)} 0%, ${main} 46%, ${inLightFor(main, -0.42, letters)} 100%`));
    relief(g, [0, 0, width, height], { at: [width * 0.42, height + 420], radius: 1000, petals: 52, alpha: 0.12, lit: "#ffffff", shade: SHADE });
  });
  line(g, edge(3), "#ffffff", 1.2, 0.5);
}

export function Banner({ side = null, text, crest, figure }: ComponentProps<LookParts["Banner"]>) {
  const c = useTheme();
  const { main, trim } = useSide(side);
  const letters = crest ? lettersOn(main, trim) : c.onVivid;
  return (
    <div className={cn(l.banner, !crest && l.alone)} style={{ color: letters }}>
      <Under paint={paintBanner} by={{ c, main: crest ? main : null, letters }} out={18} />
      {crest && (
        <span className={l.crest}>
          <Medallion x={0} y={0} r={42} team={crest} />
        </span>
      )}
      <Name forms={text} max={crest ? 36 : 34} min={23} counts={!crest} className={l.whole} />
      {figure && (
        <span className={l.score}>
          <b>{figure.value}</b>
          {figure.note && <Grown forms={figure.note} max={25} min={22} className={l.of} />}
        </span>
      )}
    </div>
  );
}
