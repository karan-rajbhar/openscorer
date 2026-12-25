"use client";

/** A strong line over the card's edges: a side's enamel with what they have to do; over a list the side itself, their crest and what they made. */

import { useContext, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { LookParts } from "../../parts";
import { Fit, Numbers } from "../../shared";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Art, enamel, LEAN } from "../draw";
import { Name } from "../letters";
import { Beyond } from "./card";
import css from "./faces.module.css";
import { apart } from "./figure";

const H = 62;
const CUT = Math.round(H * LEAN);

export const Banner: LookParts["Banner"] = ({ side = null, text, crest, figure }) => {
  const beyond = useContext(Beyond);
  const texts = [text].flat();
  const [number, words] = figure?.note ? apart(figure.note) : [null, null];
  return (
    <div className={css.banner} style={{ height: H, marginLeft: -beyond.left, marginRight: -beyond.right, color: side ? inkOf(side)("ink") : g("text"), "--cut": `${CUT / 2}px` } as CSSProperties}>
      <span className={css.bannerGround} style={{ clipPath: `polygon(${CUT}px 0, 100% 0, calc(100% - ${CUT}px) 100%, 0 100%)` }}>
        <Art box={[0, 0, 1900, H]}>
          {(pen) => (
            <>
              {side ? enamel(pen, side, -100, 2000, 0, H) : <path d={`M0 0H1900V${H}H0Z`} fill={pen.down(0, H, [[0, g("ball-0")], [0.4, g("ball-1")], [1, g("lane")]])} />}
              <path d={`M0 ${H - 2.4}H1900V${H}H0Z`} fill={pen.keel(0, 1500, [0.2, 0.66])} />
            </>
          )}
        </Art>
      </span>
      {(["left", "right"] as const).map((at) => (
        <Art key={at} box={[-20, 0, CUT + 40, H]} style={at === "left" ? undefined : { left: "auto", right: -20 }}>
          {(pen) => pen.double(CUT / 2, 0, H, at === "left" ? -1 : 1, { w: 3, gap: 3.4, hair: 1.2 })}
        </Art>
      ))}
      {crest && (
        <span className={css.bannerCrest}>
          <Crest team={crest} size={H + 22} />
        </span>
      )}
      <span className={cn(css.bannerText, !crest && css.bannerLine)}>
        {crest ? (
          <Name forms={text} max={36} min={22} wide={86} whole />
        ) : (
          <Fit forms={texts} max={36} min={25}>
            {(form) => <Numbers text={texts[form]!} />}
          </Fit>
        )}
      </span>
      {figure && (
        <span className={css.bannerFigure}>
          {figure.value}
          <span>
            {number && <b>{number}</b>} {words}
          </span>
        </span>
      )}
    </div>
  );
};
