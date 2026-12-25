"use client";

/** Who pays: a piece of the pearl ribbon in the upper corner, and the line of running text at the foot. */
import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { SponsorItem } from "../../types";
import { Crawl, SAFE, TICKER } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { Name } from "./letters";
import { useMotion } from "./live";
import { Art, arched, box, clear, fill, glow, gradient, line, metal, pearl, relief, SHADE, shadow, within, type Pen } from "./paint";
import { drawRose, runInk, smooth } from "./rose";
import p from "./sponsor.module.css";
import s from "./stage.module.css";
import { useTheme, type Theme } from "./theme";

const HEIGHT = 88;

function paintPlate(g: Pen, { c, width }: { c: Theme; width: number }): void {
  const edge = arched(0, 0, width, HEIGHT, { sag: 8, left: 14 });
  shadow(g, edge(0), clear(SHADE, 0.55), 8, 6);
  fill(g, edge(0), metal(g, 0, HEIGHT));
  fill(g, edge(2.4), pearl(g, 0, HEIGHT));
  within(g, edge(2.4), () => {
    relief(g, [0, 0, width, HEIGHT], { at: [width - 26, HEIGHT / 2], radius: 760, petals: 40, alpha: 0.2, lit: "#ffffff", shade: c.silk });
    // Out of its end a few petals open, as beside the score.
    const ink = runInk(c.lit, c.shade);
    drawRose(g, { x: width + 14, y: HEIGHT / 2, petals: 26, radius: 300, from: 1, edge: { width: 0.9, alpha: 0.7 }, paint: ({ far }) => (far > 122 ? null : { ink, at: 0.1 + 0.9 * smooth(30, 118, far), more: 0.1, alpha: 1 - 0.86 * smooth(52, 120, far) }) });
    fill(g, box(0, HEIGHT - 6, width, 6), gradient(g, 0, 0, width, 0, `${c.vivid1} 0%, ${c.vivid2} 60%, ${c.vivid1} 100%`));
    fill(g, box(0, HEIGHT - 7, width, 1), "#ffffff");
  });
}

/** Their logo on pearl; without one their name and what they say of themselves. `least`: how small its letters may be. */
export function SponsorMark({ sponsor: { name, tagline, logoUrl }, least = 19, className, style }: { sponsor: SponsorItem; least?: number; className?: string; style?: CSSProperties }) {
  const c = useTheme();
  const width = least > 19 ? 504 : 440;
  const img = useImageFallback(logoUrl);
  return (
    <div className={cn(p.mark, className)} style={{ width, height: HEIGHT, ...style }}>
      <Art at={[-20, -24, width + 60, HEIGHT + 60]} paint={paintPlate} by={{ c, width }} />
      {img.show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt={name} onError={img.onError} className={p.logo} />
      ) : (
        <span className={p.words}>
          <Name forms={name} max={32} min={least} className={p.name} />
          {tagline && <Name forms={tagline} max={Math.max(21, least)} min={least} className={p.tagline} />}
        </span>
      )}
    </div>
  );
}

export function Sponsors({ sponsor, layout }: OverlayElementProps["sponsors"]) {
  const moves = useMotion();
  return (
    <div className={cn(s.look, p.corner, !moves && s.still)} style={{ right: SAFE.x, top: layout === "top" ? 172 : SAFE.y }}>
      <SponsorMark key={sponsor.id} sponsor={sponsor} className={p.comes} />
    </div>
  );
}

function paintLine(g: Pen, c: Theme): void {
  const all = box(0, 0, 1920, TICKER.height);
  fill(g, all, gradient(g, 0, 0, 0, TICKER.height, `${c.lacquer1} 0%, ${c.lacquer2} 34%, ${c.lacquer3} 100%`));
  glow(g, [0, 0, 1920, 40], c);
  within(g, all, () => relief(g, [0, 0, 1920, TICKER.height], { at: [960, 420], radius: 1300, petals: 64, alpha: 0.12, lit: c.fold1, shade: c.fold2 }));
  fill(g, box(0, 0, 1920, 2.5), metal(g, 0, 2.5));
  line(g, box(-2, 3.4, 1924, 60), "#8ea6ff", 1, 0.4);
}

/** The words run out of the lacquer at one end and into it at the other. */
export function Ticker({ text }: OverlayElementProps["ticker"]) {
  const c = useTheme();
  return (
    <div className={cn(s.look, p.line)} style={{ height: TICKER.height }}>
      <Art at={[0, 0, 1920, TICKER.height]} paint={paintLine} by={c} />
      <Crawl text={text} className={p.text} />
      <span className={p.ends} />
    </div>
  );
}
