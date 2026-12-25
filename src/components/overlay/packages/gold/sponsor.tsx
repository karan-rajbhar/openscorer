"use client";

/** The sponsor's plate, in the corner and on the opener, and the running text. */

import { cn } from "~/lib/utils";
import type { SponsorItem } from "../../types";
import { Crawl } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { Swap } from "./change";
import { g } from "./colours";
import { Art, glass, slab } from "./draw";
import css from "./gold.module.css";
import { Name } from "./letters";
import { Root } from "./root";

const PLATE = { x0: 1524, x1: 1836, y0: 40, y1: 132 };

export const Sponsors = ({ sponsor, layout }: OverlayElementProps["sponsors"]) => (
  <Root label="Sponsor">
    <div className={cn(css.layer, css.fromRight)} style={layout === "top" ? { top: 132 } : undefined}>
      <Swap id={sponsor.id} value={sponsor} by="wipe">
        {(now) => <SponsorPlate sponsor={now} />}
      </Swap>
    </div>
  </Root>
);

/** A logo stands on white, whatever ground it comes with; a name on the glass. */
export function SponsorPlate({ sponsor }: { sponsor: SponsorItem }) {
  const logo = useImageFallback(sponsor.logoUrl);
  const { x0, x1, y0, y1 } = PLATE;
  const lean = ((y1 - y0) * 0.4663) / 2 + 8;
  return (
    <>
      <Art box={[x0 - 60, y0 - 20, x1 - x0 + 120, y1 - y0 + 60]}>
        {(pen) => (
          <>
            <path d={slab(x0, x1, y0 + 6, y1 + 5, (y0 + y1) / 2 + 6)} opacity={0.42} filter={pen.soft(6)} />
            {pen.double(x0, y0, y1, -1)}
            {pen.double(x1, y0, y1, 1)}
            <path d={slab(x0 - 1, x1 + 1, y0 - 1.4, y1 + 1.4)} fill={pen.keel(x0, x1, [0.5])} />
            {logo.show ? <path d={slab(x0, x1, y0, y1)} fill={pen.down(y0, y1, [[0, "#fff"], [0.7, "#fff"], [1, g("steel-0")]])} /> : glass(pen, slab(x0, x1, y0, y1), y0, y1)}
          </>
        )}
      </Art>
      <div className={css.sponsor} style={{ left: x0 + lean, top: y0 + 9, width: x1 - x0 - 2 * lean, height: y1 - y0 - 18 }}>
        {logo.show ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sponsor.logoUrl} alt={sponsor.name} onError={logo.onError} />
        ) : (
          <>
            <span className={css.sponsorName}>
              <Name forms={sponsor.name} max={34} min={22} />
            </span>
            {sponsor.tagline && (
              <span className={css.tagline}>
                <Name forms={sponsor.tagline} max={23} min={22} />
              </span>
            )}
          </>
        )}
      </div>
    </>
  );
}

export const Ticker = ({ text }: OverlayElementProps["ticker"]) => (
  <Root label="Running text">
    <Art box={[0, 1036, 1920, 44]}>
      {(pen) => (
        <>
          {glass(pen, "M0 1036H1920V1080H0Z", 1036, 1080)}
          <path d="M0 1036H1920V1037.8H0Z" fill={pen.keel(0, 1920, [0.24, 0.76])} />
        </>
      )}
    </Art>
    <div className={css.ticker}>
      <Crawl text={text} />
    </div>
  </Root>
);
