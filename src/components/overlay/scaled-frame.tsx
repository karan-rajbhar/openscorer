"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { CANVAS } from "./packages/shared/layout";

/**
 * The overlay's 1920x1080 picture at the width of its box, over a
 * checkerboard that stands for "transparent". Its parts are `fixed`: inside a
 * scaled box that means the box. `label`: its name; without one it only
 * decorates the control it stands in.
 */
export function ScaledFrame({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? el.clientWidth;
      setScale(width / CANVAS.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={box}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#141821] bg-[repeating-conic-gradient(#1c212c_0%_25%,#141821_0%_50%)] bg-size-[24px_24px]",
        className,
      )}
    >
      {scale > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 origin-top-left"
          style={{ ...CANVAS, transform: `scale(${scale})` }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
