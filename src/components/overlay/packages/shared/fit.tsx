"use client";

/**
 * One line of text as large as its place allows.
 *
 * Names here have up to 60 letters and their places a fixed width. A text
 * that does not fit gets smaller, down to `min`; if that is not enough, the
 * next of its `forms` takes its place (the full name, the short one, the
 * code), largest again. Only the last form is ever cut, with an ellipsis.
 *
 * Its box needs a width that does not come from the text: a fixed one, or
 * `flex: 1 1 0` in a row (it has `min-width: 0` itself).
 */

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { surnameOf } from "~/lib/surname";
import { cn } from "~/lib/utils";
import { shortName } from "./derive";
import { teamCode } from "./facts";

/** A person's name, then shorter: "Venkatanarasimha Raghavan", "V. Raghavan", "Raghavan". */
export function nameForms(name: string | null | undefined): string[] {
  const full = (name ?? "").trim().replace(/\s+/g, " ");
  return distinct([full, shortName(full, 18), shortName(full, 14), surnameOf(full)]);
}

/** A team's name, then its code. */
export function teamForms(
  name: string | null | undefined,
  code: string | null | undefined,
): string[] {
  return distinct([(name ?? "").trim(), teamCode(code, name)]);
}

const distinct = (all: string[]) => [...new Set(all.filter(Boolean))];

/** Names for one line: in full, the surnames, then fewer of them and how many more there are ("Shah and 3 more"). */
export function namesInLine(names: readonly string[]): string[][] {
  const last = names.map(surnameOf);
  const fewer = last.slice(1).map((_, i) => {
    const shown = last.slice(0, last.length - 1 - i);
    return [...shown.slice(0, -1), `${shown.at(-1)} and ${i + 1} more`];
  });
  return names.join() === last.join() ? [last, ...fewer] : [[...names], last, ...fewer];
}

/** The first form that fits at `min` or more, as large as it may be; else the last, at `min`. */
export function fitOf(
  widths: readonly number[],
  room: number,
  max: number,
  min: number,
): { form: number; size: number } {
  for (const [form, width] of widths.entries()) {
    const size = width <= room ? max : Math.floor((max * room * 2) / width) / 2;
    if (size >= min) return { form, size };
  }
  return { form: Math.max(0, widths.length - 1), size: min };
}

export function Fit({
  forms,
  max,
  min,
  className,
  style,
  children,
}: {
  /** The text, and what stands in for it where it is too long. */
  forms: string | readonly string[];
  /** Letter sizes in px. */
  max: number;
  min: number;
  className?: string;
  style?: CSSProperties;
  /** Draws the form that fits, where it is more than its letters (a mark between two names): no wider than those. */
  children?: (form: number) => ReactNode;
}) {
  const texts = typeof forms === "string" ? [forms] : forms;
  const key = texts.join("\n");
  const box = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ form: 0, size: max });

  // Before the first paint, and again when the place or the fonts change.
  useLayoutEffect(() => {
    const measure = () => {
      const room = box.current?.clientWidth ?? 0;
      const ruler = probe.current;
      if (!room || !ruler) return;
      const widths = key.split("\n").map((text) => {
        ruler.textContent = text;
        return ruler.offsetWidth;
      });
      ruler.textContent = "";
      const next = fitOf(widths, room, max, min);
      setFit((now) =>
        now.form === next.form && now.size === next.size ? now : next,
      );
    };
    measure();
    const watcher =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    if (box.current) watcher?.observe(box.current);
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      watcher?.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [key, max, min]);

  return (
    <span
      ref={box}
      className={cn("relative block min-w-0 overflow-hidden", className)}
      style={style}
    >
      <span
        className="block overflow-hidden text-ellipsis whitespace-nowrap"
        style={{ fontSize: fit.size }}
      >
        {children ? children(Math.min(fit.form, texts.length - 1)) : (texts[fit.form] ?? texts[0])}
      </span>
      <span
        ref={probe}
        aria-hidden="true"
        className="invisible absolute left-0 top-0 whitespace-nowrap"
        style={{ fontSize: max }}
      />
    </span>
  );
}
