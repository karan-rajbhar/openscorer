"use client";

/**
 * Lower thirds' visuals (the Standard package's strap elements): the strap,
 * single-line, title-and-text and baseline shapes. Pure: what they say is in
 * `~/lib/overlay/strap-text`, and `lower-third-straps.tsx` decides what is on
 * air and for how long.
 */

import { strapText, type StrapText } from "~/lib/overlay/strap-text";
import { cn } from "~/lib/utils";
import { OV, OverlayFrame, type OverlayThemeProps } from "./overlay-kit";
import type {
  ActiveLowerThirdStrap,
  LayoutMode,
  LiveMatchState,
} from "./types";

export { strapText, type StrapText };

const POSITION_CLASS: Partial<Record<LayoutMode, string>> = {
  top: "top-28 left-1/2 -translate-x-1/2",
  compact: "bottom-76 left-12",
};

export function Strap({ text }: { text: StrapText }) {
  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-lg",
        OV.bar,
        OV.shadow,
      )}
    >
      {text.badge && (
        <div
          className={cn(
            "flex max-w-[16rem] shrink-0 items-center px-5 text-lg font-semibold",
            OV.accent,
          )}
        >
          <span className="truncate">{text.badge}</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center px-6 py-3">
        <h3 className="truncate text-[1.75rem] font-semibold leading-tight">
          {text.title}
        </h3>
        {text.subtitle && (
          <p
            className={cn(
              "truncate text-lg tabular-nums leading-tight",
              OV.barMuted,
            )}
          >
            {text.subtitle}
          </p>
        )}
      </div>
      {text.detail && (
        <div
          className={cn(
            "flex max-w-[20rem] shrink-0 items-center px-6 text-lg tabular-nums",
            OV.panel,
          )}
        >
          <span className="truncate">{text.detail}</span>
        </div>
      )}
    </div>
  );
}

/** A "single" message: one line where the score bar sits. */
export function SingleLine({ text }: { text: StrapText }) {
  return (
    <div
      className={cn(
        "flex h-22 items-center gap-6 overflow-hidden rounded-lg px-8",
        OV.bar,
        OV.shadow,
      )}
    >
      {text.badge && (
        <span
          className={cn(
            "shrink-0 rounded px-3 py-1 text-lg font-semibold",
            OV.accent,
          )}
        >
          {text.badge}
        </span>
      )}
      <span className="truncate text-[2rem] font-semibold">{text.title}</span>
    </div>
  );
}

/** A "double" message: a title and body card. */
export function DoubleCard({ text }: { text: StrapText }) {
  return (
    <div className={cn("overflow-hidden rounded-lg", OV.shadow)}>
      <div className={cn("px-7 py-4", OV.bar)}>
        {text.badge && (
          <p className={cn("text-base font-medium", OV.barMuted)}>
            {text.badge}
          </p>
        )}
        <h3 className="text-balance text-[2rem] font-semibold leading-tight">
          {text.title}
        </h3>
      </div>
      {text.subtitle && (
        <p className={cn("px-7 py-4 text-[1.375rem] leading-snug", OV.card)}>
          {text.subtitle}
        </p>
      )}
    </div>
  );
}

/** A "baseline" message: a thin line along the bottom, the score stays. */
export function Baseline({ text }: { text: StrapText }) {
  return (
    <div
      className={cn(
        "flex h-11 items-center gap-4 rounded-md px-5 text-lg",
        OV.panel,
        OV.shadow,
      )}
    >
      {text.badge && <span className="font-semibold">{text.badge}</span>}
      <span className="truncate">{text.title}</span>
    </div>
  );
}


/** A lower third as the Standard package draws it, placed for the layout. */
export function StrapView({
  strap,
  state,
  layout,
  theme,
  customColors,
  ballsPerOver = 6,
}: OverlayThemeProps & {
  strap: ActiveLowerThirdStrap;
  state: LiveMatchState;
  layout: LayoutMode;
  ballsPerOver?: number;
}) {
  const text = strapText(strap, state, ballsPerOver);
  if (!text || !text.title) return null;

  const form = strap.type === "message" ? (strap.form ?? "double") : null;
  const position =
    form === "single"
      ? "bottom-[40px] left-1/2 w-[calc(100%-6rem)] max-w-[110rem] -translate-x-1/2"
      : form === "baseline"
        ? "bottom-2 left-1/2 w-[calc(100%-6rem)] max-w-[110rem] -translate-x-1/2"
        : cn(
            "w-full max-w-5xl px-12",
            POSITION_CLASS[layout] ??
              "bottom-46 left-1/2 -translate-x-1/2",
          );

  return (
    <OverlayFrame
      state={state}
      theme={theme}
      customColors={customColors}
      data-strap-type={strap.type}
      className={cn(
        "pointer-events-none fixed z-30 duration-300 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none",
        position,
      )}
    >
      {form === "single" ? (
        <SingleLine text={text} />
      ) : form === "baseline" ? (
        <Baseline text={text} />
      ) : form === "double" ? (
        <DoubleCard text={text} />
      ) : (
        <Strap text={text} />
      )}
    </OverlayFrame>
  );
}
