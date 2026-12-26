"use client";

import { useContext, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MotionPreferenceContext } from "../motion";
import css from "./gold.module.css";

/** Under everything this look draws: its letters, and stillness where a preview asks for it. */
export function Root({ label, className, style, children }: { label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  return (
    <section aria-label={label} className={cn(css.root, respectReducedMotion && css.gentle, className)} style={style}>
      {children}
    </section>
  );
}
