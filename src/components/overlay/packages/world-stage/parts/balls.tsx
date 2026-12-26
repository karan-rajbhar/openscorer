"use client";

/** The balls of an over in a row; what a producer has to say. */
import { useContext, type ComponentProps } from "react";
import { cn } from "~/lib/utils";
import { CARD_BODY, type LookParts } from "../../parts";
import { overBall, trayOf } from "../../shared";
import { Ball, ToCome } from "../emblems";
import { OnThird, Step } from "./third";
import t from "./third.module.css";

export function Balls({ tokens, toCome = 0, size = "third" }: ComponentProps<LookParts["Balls"]>) {
  const at = useContext(OnThird);
  const card = size === "card";
  const gap = card ? 18 : 12;
  const { shown, size: height } = trayOf(tokens.map(overBall), toCome, { room: at?.room ?? CARD_BODY.slim, size: card ? 92 : 46, least: 30, gap, letter: 0.5 });
  const list = (
    <ol aria-label="Balls" className={cn(t.balls, card && t.ballsCard)} style={{ columnGap: gap }}>
      {shown.map((ball, i) => (
        <li key={i}>
          <Ball ball={ball} size={height} />
        </li>
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <li key={`to-come-${i}`} data-to-come="">
          <ToCome size={height} />
        </li>
      ))}
    </ol>
  );
  return at ? (
    <Step at={at} vivid={false}>
      {list}
    </Step>
  ) : (
    list
  );
}

/** Up to two lines. */
export function Note({ text }: ComponentProps<LookParts["Note"]>) {
  const at = useContext(OnThird);
  const words = <p className={cn(t.note, text.length > (at?.room ?? CARD_BODY.slim) / 14 && t.long)}>{text}</p>;
  return at ? (
    <Step at={at} vivid>
      {words}
    </Step>
  ) : (
    words
  );
}
