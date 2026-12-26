"use client";

/** One line cut in two, in the colours of both. */
import { useContext, type ComponentProps } from "react";
import { cn } from "~/lib/utils";
import type { LookParts } from "../../parts";
import { lchOf } from "../../shared";
import { useSide } from "../emblems";
import { Digits } from "../letters";
import { box, clear, fill, gradient, line, metal, relief, SHADE, shadow, within, type Pen } from "../paint";
import { inLight } from "../theme";
import { Under, type Size } from "./ground";
import { Grown } from "./letters";
import { OnThird, Step } from "./third";
import t from "./third.module.css";

type Props = ComponentProps<LookParts["Share"]>;

/** Enamel in a steel rim, cut like a fold. */
function paintShare(g: Pen, { width, height, part, left, right }: Size & { part: number; left: string; right: string }): void {
  const all = box(0, 0, width, height);
  shadow(g, all, clear(SHADE, 0.45), 4, 3);
  fill(g, all, metal(g, 0, height));
  const cut = 2.5 + ((width - 5) * Math.min(100, Math.max(0, part))) / 100;
  const lean = Math.min(6, cut, width - cut);
  const halves = [
    [left, new Path2D(`M2.5 2.5H${cut + lean}L${cut - lean} ${height - 2.5}H2.5Z`)],
    [right, new Path2D(`M${cut + lean} 2.5H${width - 2.5}V${height - 2.5}H${cut - lean}Z`)],
  ] as const;
  for (const [colour, half] of halves) {
    within(g, half, () => {
      fill(g, all, gradient(g, 0, 0, 0, height, `${inLight(colour, 0.24)} 0%, ${colour} 46%, ${inLight(colour, -0.42)} 100%`));
      relief(g, [0, 0, width, height], { at: [width / 2, height + 260], radius: Math.max(700, width * 0.8), petals: 64, alpha: 0.14, lit: "#ffffff", shade: "#02041c" });
    });
  }
  if (part > 0 && part < 100) line(g, new Path2D(`M${cut + lean} 2.5L${cut - lean} ${height - 2.5}`), "#ffffff", 3);
}

const Part = ({ label, value }: Props["left"]) => (
  <span className={t.part}>
    <Grown forms={label} max={26} min={22} />
    <b>
      <Digits>{value}</Digits>
    </b>
  </span>
);

export function Share({ part, left, right, size = "third" }: Props) {
  const at = useContext(OnThird);
  const [one, two] = [useSide(left.side).main, useSide(right.side).main];
  // Both of one side: the same colour, once in the light.
  const other = left.side === right.side ? inLight(two, lchOf(two).l > 0.6 ? -0.5 : 0.55) : two;
  const drawn = (
    <div className={cn(t.share, size === "card" && t.shareCard)}>
      <Part {...left} />
      <span className={t.line}>
        <Under paint={paintShare} by={{ part, left: one, right: other }} out={14} />
      </span>
      <Part {...right} />
    </div>
  );
  return at ? (
    <Step at={{ ...at, last: true }} vivid={false}>
      {drawn}
    </Step>
  ) : (
    drawn
  );
}
