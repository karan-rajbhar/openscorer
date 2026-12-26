/** What lies under a row, a tile or a line of words: the look's three materials for a box whose size nobody knows beforehand. */

import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { paint, type Paint } from "../colour";
import css from "./parts.module.css";

const TONES = ["on", "main", "hot", "top", "foot", "deep", "gloss", "break", "lamp", "slat-a", "slat-b", "slat-c", "edge-a", "edge-b", "edge-c"] as const;
/** A side's enamel for what is drawn in CSS: `var(--c-main)`. */
export const dye = (side: Paint) => Object.fromEntries(TONES.map((t) => [`--c-${t}`, paint(side)(t)])) as CSSProperties;

/**
 * It fills the box it stands in and leans about its middle, so rows step along
 * the edge. In a card it runs on to the card's leaning end (`useSheet`).
 */
export const Plate = ({ kind = "glass", side, className, style }: { kind?: "glass" | "lit" | "enamel"; side?: Paint; className?: string; style?: CSSProperties }) => (
  <i aria-hidden="true" data-plate="" className={cn(css.plate, css[kind], className)} style={side === undefined ? style : { ...dye(side), ...style }} />
);
