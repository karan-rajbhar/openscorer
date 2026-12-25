"use client";

/**
 * Franchise night's corner plate (the sponsor whose turn it is) and the crawl
 * along the bottom edge.
 */

import { cn } from "~/lib/utils";
import type { OverlayElementProps } from "../types";
import {
  DISPLAY,
  FnRoot,
  GoldRule,
  Kicker,
  LIFT,
  SAFE,
  SAFE_WIDTH,
  TEXT,
  chamfer,
  deepGlass,
  goldFill,
} from "./kit";
import { FN } from "./theme";

export function FranchiseSponsor({ sponsor }: OverlayElementProps["sponsors"]) {
  return (
    <FnRoot className="fixed z-20" style={{ right: SAFE.x, top: SAFE.y }}>
      <div style={LIFT} className="fn-a-slide-r">
        <div className="flex max-w-120 min-w-0 items-center gap-4 px-5 py-3" style={{ clipPath: chamfer(10), background: "linear-gradient(180deg, #ffffff 0%, #eef0f6 100%)", color: "#10131d" }}>
          {sponsor.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sponsor.logoUrl} alt={sponsor.name} className="h-18 max-w-48 object-contain" />
          )}
          <span className="min-w-0 text-right leading-tight">
            <span className={cn(DISPLAY, "block truncate")} style={{ fontSize: "1.875rem" }}>
              {sponsor.name}
            </span>
            {sponsor.tagline && (
              <span className={cn(TEXT, "block truncate font-semibold")} style={{ fontSize: "1.5rem", color: "#4b5068" }}>
                {sponsor.tagline}
              </span>
            )}
          </span>
        </div>
      </div>
    </FnRoot>
  );
}

/** A crawl: the text twice, scrolled half its width per lap. */
export function FranchiseTicker(p: OverlayElementProps["ticker"]) {
  const text = p.text.trim();
  if (!text) return null;
  // About 110 px a second whatever the length.
  const lap = Math.max(18, Math.round((text.length * 15 + 160) / 110));
  return (
    <FnRoot className="fixed z-20" style={{ left: SAFE.x, bottom: 6, width: SAFE_WIDTH }}>
      <div style={LIFT}>
        <GoldRule />
        <div className="flex h-11 items-stretch overflow-hidden" style={deepGlass()}>
          <span className="relative z-10 flex shrink-0 items-center px-1">
            <Kicker size="sm">Latest</Kicker>
          </span>
          <div className="relative min-w-0 flex-1 overflow-hidden">
            <div
              className="fn-a-crawl absolute inset-y-0 left-0 flex items-center whitespace-nowrap"
              style={{ ["--fn-crawl" as string]: `${lap}s` }}
            >
              {[0, 1].map((k) => (
                <span key={k} aria-hidden={k === 1} className={cn(TEXT, "flex items-center gap-6 pr-24 font-semibold")} style={{ fontSize: "1.375rem" }}>
                  <span aria-hidden="true" className="block h-2.5 w-2.5 rotate-45" style={{ background: FN.gold }} />
                  {text}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </FnRoot>
  );
}
