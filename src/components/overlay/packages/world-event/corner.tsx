"use client";

/**
 * World event's pieces outside the bar: the sponsor whose turn it is in the
 * top right corner, and the ticker along the bottom edge.
 */

import type { OverlayElementProps } from "../types";
import { Root } from "./kit";
import { SAFE } from "../shared/layout";

export function WorldEventSponsor({ sponsor, state }: OverlayElementProps["sponsors"]) {
  return (
    <Root state={state} data-testid="we-sponsors" className="we-paper we-lift flex max-w-[480px] items-center gap-4 px-5 py-3" style={{ right: SAFE.x, top: SAFE.y }}>
      {sponsor.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} className="h-[72px] max-w-[190px] object-contain" />
      )}
      <span className="flex min-w-0 flex-col items-end text-right">
        <span className="we-name we-trunc max-w-full text-[30px]">{sponsor.name}</span>
        {sponsor.tagline && <span className="we-ink-muted we-trunc max-w-full text-[24px] font-semibold">{sponsor.tagline}</span>}
      </span>
    </Root>
  );
}

export function WorldEventTicker(p: OverlayElementProps["ticker"]) {
  if (!p.text.trim()) return null;
  return (
    <Root state={p.state} data-testid="we-ticker" className="inset-x-0 bottom-0 flex h-[46px] items-stretch overflow-hidden">
      <span className="we-accent we-label we-cut-r z-10 flex shrink-0 items-center pr-10 text-[19px]" style={{ paddingLeft: SAFE.x, ["--we-cut" as string]: "18px" }}>
        Latest
      </span>
      <div className="we-night ml-[-18px] flex min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap">
        <div className="we-marquee inline-flex items-center text-[21px] font-bold">
          <span className="px-14">{p.text}</span>
          <span className="px-14" aria-hidden="true">
            {p.text}
          </span>
        </div>
      </div>
    </Root>
  );
}
