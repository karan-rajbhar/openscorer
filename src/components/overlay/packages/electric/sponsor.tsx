"use client";

/** Who pays for it: in the upper corner, and in the opener. And the running text along the lower edge. */

import type { SponsorItem } from "../../types";
import { Crawl, useBefore } from "../shared/bar";
import { Fit } from "../shared/fit";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { el } from "./colour";
import styles from "./electric.module.css";
import { Letters } from "./letters";
import { Art, Glass, Lean, Slat } from "./material";

/** A plate of white enamel that leans: every logo holds on it, whatever its colours and with a ground of its own too. `plain`: in one colour. */
export function Plaque({ sponsor, height, width, plain = false }: { sponsor: SponsorItem; height: number; width: number; plain?: boolean }) {
  const logo = useImageFallback(sponsor.logoUrl);
  return (
    <span className={styles.plaque} style={{ height }}>
      <span className={styles.brand}>
        {logo.show ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sponsor.logoUrl!} alt="" onError={logo.onError} data-plain={plain || undefined} style={{ maxWidth: width, height: height * 0.62 }} />
            <span className="sr-only">{sponsor.name}</span>
          </>
        ) : (
          <Fit forms={sponsor.name} max={Math.min(44, height * 0.4)} min={22} className={styles.head} style={{ width, textAlign: "center" }} />
        )}
      </span>
    </span>
  );
}

/** Below the bar where that is on top. Another sponsor is wiped over the one before. */
export function SponsorCorner({ sponsor, layout }: OverlayElementProps["sponsors"]) {
  const before = useBefore(sponsor);
  return (
    <Letters className={styles.sponsor} style={{ top: layout === "top" ? 176 : 40 }} aria-label="Sponsor">
      {[before, sponsor].map(
        (one) =>
          one && (
            <span key={one.id} className={styles.turn} data-gone={one !== sponsor || undefined} aria-hidden={one !== sponsor || undefined}>
              <Plaque sponsor={one} height={84} width={300} />
              {one.tagline && (
                <span className={styles.motto}>
                  <span className={styles.lab}>{one.tagline}</span>
                </span>
              )}
            </span>
          ),
      )}
    </Letters>
  );
}

/** One line of night glass along the picture's lower edge. */
export function Ticker({ text }: OverlayElementProps["ticker"]) {
  return (
    <Letters className={styles.ticker} aria-label="News">
      <Art width={1920} height={44}>
        <Glass x1={0} x2={1920} y1={0} y2={44} />
      </Art>
      <Crawl text={text} className={styles.crawl} />
      <Art width={1920} height={44}>
        <Lean mid={22}>
          <rect x={-30} width={76} height={44} fill={el("rail")} />
          <Slat x={46} width={9} y1={0} y2={44} side={1} />
          <Slat x={59} width={5} y1={0} y2={44} side={1} kind="edge" />
          <Slat x={1856} width={5} y1={0} y2={44} side={2} kind="edge" />
          <Slat x={1865} width={9} y1={0} y2={44} side={2} />
          <rect x={1874} width={80} height={44} fill={el("rail")} />
        </Lean>
      </Art>
    </Letters>
  );
}
