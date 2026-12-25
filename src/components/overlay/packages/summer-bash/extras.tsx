"use client";

/**
 * Summer bash's corner (the sponsor whose turn it is, top right) and the
 * ticker along the foot of the picture, under the score bar.
 */

import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { OverlayElementProps } from "../types";
import { Frame, neonStyle, s, SAFE_X, SAFE_Y } from "./kit";

export function Sponsor({ sponsor, state }: OverlayElementProps["sponsors"]) {
  return (
    <Frame state={state} className="fixed z-20" style={{ top: SAFE_Y, right: SAFE_X }}>
      <div
        style={{ ...neonStyle("magenta"), "--k": "16px" } as CSSProperties}
        className={cn(s.glass, s.slant, s.edgeBottom, "flex max-w-120 items-center gap-4 overflow-hidden px-9 py-3")}
      >
        {sponsor.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sponsor.logoUrl} alt={sponsor.name} className="relative z-10 h-18 max-w-48 object-contain" />
        )}
        <span className="relative z-10 min-w-0 text-right leading-tight">
          <span className={cn(s.semi, "block truncate text-[1.875rem] font-extrabold")}>{sponsor.name}</span>
          {sponsor.tagline && (
            <span className={cn(s.semi, "block truncate text-[1.5rem] font-semibold text-(--sb-mist)")}>{sponsor.tagline}</span>
          )}
        </span>
      </div>
    </Frame>
  );
}

export function Ticker(p: OverlayElementProps["ticker"]) {
  const { text, state } = p;
  if (!text.trim()) return null;
  return (
    <Frame
      state={state}
      className="fixed inset-x-0 bottom-0 z-20 flex h-11.5 items-stretch"
    >
      <div className={cn(s.well, s.edgeTop, "absolute inset-0")} style={neonStyle("magenta")} />
      <div
        style={{ ...neonStyle("magenta"), "--k": "14px", marginLeft: SAFE_X } as CSSProperties}
        className={cn(s.neon, s.slant, s.label, "relative z-10 flex shrink-0 items-center px-7 text-[1.0625rem]")}
      >
        <span className="relative z-10">Update</span>
      </div>
      <div className="relative z-10 flex min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap" style={{ marginRight: SAFE_X }}>
        <div className={cn(s.crawl, s.semi, "inline-flex items-center text-[1.375rem] font-bold")}>
          <span className="mx-12">{text}</span>
          <span aria-hidden="true" className="mx-2 h-4 w-[3px] skew-x-[-20deg] bg-(--sb-magenta)" />
          <span className="mx-12" aria-hidden="true">
            {text}
          </span>
          <span aria-hidden="true" className="mx-2 h-4 w-[3px] skew-x-[-20deg] bg-(--sb-magenta)" />
        </div>
      </div>
    </Frame>
  );
}
