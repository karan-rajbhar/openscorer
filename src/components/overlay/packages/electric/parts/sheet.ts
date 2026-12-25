"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { at } from "../material";

/** How far one box stands from the other, px, whatever moves on its way in. */
function placeIn(sheet: HTMLElement, box: HTMLElement): [x: number, y: number] {
  let [x, y] = [0, 0];
  for (let e: HTMLElement | null = box; e && e !== sheet; e = e.offsetParent as HTMLElement | null) [x, y] = [x + e.offsetLeft, y + e.offsetTop];
  return [x, y];
}

/**
 * A card is as high as what is in it, and its right side is one leaning line.
 * How high it is, and how far each plate that reaches this line runs on to it,
 * is worked out before it is seen, and again when a row comes.
 */
export function useSheet(head: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [{ height, whole }, set] = useState({ height: 760, whole: false });
  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    const lay = () => {
      const all = sheet.offsetHeight;
      if (!all) return;
      const body = sheet.querySelector<HTMLElement>("[data-body]")!;
      // A chart is no stair of rows: it stands on one pane, and the card's left side is one line too. So do two players with what each made.
      const one = !!body.querySelector(':scope > svg[role="img"], :scope > [data-whole]');
      set((now) => (now.height === all && now.whole === one ? now : { height: all, whole: one }));
      const edge = body.offsetWidth - parseFloat(getComputedStyle(body).paddingRight) - 1;
      for (const plate of body.querySelectorAll<HTMLElement>("[data-plate]")) {
        const box = plate.parentElement!;
        const [x, y] = placeIn(sheet, box);
        const [end, middle] = [x + box.offsetWidth, y + box.offsetHeight / 2];
        plate.style.setProperty("--end", `${end >= edge ? Math.round(at(sheet.offsetWidth, middle, all / 2) - end) : 0}px`);
        if (one && box === body) plate.style.setProperty("--start", `${Math.round(at(0, middle, head / 2))}px`);
      }
    };
    lay();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(lay);
    watch?.observe(sheet);
    return () => watch?.disconnect();
  });
  return { ref, height, whole };
}
