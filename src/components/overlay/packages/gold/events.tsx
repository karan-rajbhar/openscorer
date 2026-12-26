"use client";

/**
 * The event cards. A six, a wicket, a hundred, five wickets and a hat-trick
 * take the picture over the bar; the others are one band over it, cut by the
 * blade into what happened and whose it was. With a photo it stands in the
 * cut; without one the word is larger, and the side's crest is on the enamel.
 */

import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { momentOf, nameForms, type Moment } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps, StingKind } from "../types";
import { Crest } from "./crest";
import { Art } from "./draw";
import { Dust, pane, Photo, Veil } from "./event-art";
import css from "./gold.module.css";
import { At, Name, Shine } from "./letters";
import { Root } from "./root";
import { Picture, Title, useCast, type PictureName } from "./word";

type Grand = "six" | "wicket" | "hundred" | "five_for" | "hat_trick";
/** How large each word is and how low it stands: beside a photo, and with the picture to itself. */
const GRAND: Record<Grand, { beside: Place; alone: Place }> = {
  six: { beside: { x: 1186, y: 624, scale: 0.8 }, alone: { x: 962, y: 652, scale: 1 } },
  wicket: { beside: { x: 1206, y: 528, scale: 0.768 }, alone: { x: 968, y: 556, scale: 1 } },
  hundred: { beside: { x: 1210, y: 600, scale: 0.78 }, alone: { x: 966, y: 590, scale: 1 } },
  five_for: { beside: { x: 1190, y: 640, scale: 0.86 }, alone: { x: 966, y: 652, scale: 0.98 } },
  hat_trick: { beside: { x: 1212, y: 596, scale: 0.78 }, alone: { x: 962, y: 590, scale: 1 } },
};
interface Place {
  x: number;
  y: number;
  scale: number;
}
const isGrand = (kind: StingKind): kind is Grand => kind in GRAND;

export function Sting(props: OverlayElementProps["sting"]) {
  const { kind, layout } = props;
  const moment = momentOf(props);
  const photo = useImageFallback(moment.person?.photo);
  const face = photo.show ? <T extends Frame>(at: T) => <Photo person={moment.person!} cold={kind === "wicket"} onError={photo.onError} {...at} /> : null;
  return (
    <Root label={moment.word}>
      <h2 className="sr-only">{moment.word}</h2>
      <div className={cn(css.layer, isGrand(kind) ? css.grand : css.band, css[layout])}>
        {isGrand(kind) ? <Whole kind={kind} moment={moment} face={face} /> : <Band kind={kind} moment={moment} face={face} />}
      </div>
    </Root>
  );
}
type Frame = { x0: number; x1: number; y0: number; y1: number };
type Face = ((at: Frame) => ReactNode) | null;

// ---- over the picture --------------------------------------------------------------

function Whole({ kind, moment, face }: { kind: Grand; moment: Moment; face: Face }) {
  const { word, usual, side, person, line } = moment;
  const at = GRAND[kind][face ? "beside" : "alone"];
  const { cast, onError } = useCast(!usual ? [] : kind === "wicket" ? ["wicketLeft", "wicketRight"] : [kind]);
  // How they were out has a line of its own under the name.
  const how = person && line.length ? line : null;
  const [y0, y1] = how ? [648, 842] : [726, 846];
  const [x0, x1, field] = face ? [566, how ? 1716 : 1660, 636] : [360, 1580, 552];
  return (
    <>
      <div className={cn(css.layer, css.appear)}>
        <Veil deep={0.82} />
        <Picture of="light" className={css.beams} />
      </div>
      <div className={cn(css.layer, css.drift)}>
        <Dust steel={kind === "wicket"} />
      </div>
      {kind === "six" && usual && <Flight x={at.x - 1186} y={at.y - 624 - (face ? 0 : 70)} />}
      {face && <div className={cn(css.layer, css.along)}>{face({ x0: 242, x1: 640, y0: 118, y1: 842 })}</div>}
      {!cast ? (
        <div className={cn(css.layer, css.slam)}>
          <Title text={word} x={at.x} y={at.y} w={face ? 1130 : 1560} max={300} />
        </div>
      ) : kind === "wicket" ? (
        <Cut {...at} onError={onError} />
      ) : (
        <div className={cn(css.layer, css.slam)}>
          <Picture of={kind} {...at} onError={onError} />
        </div>
      )}
      {(person ?? line[0]) && (
        <div className={cn(css.layer, css.open)}>
          <Art box={[x0 - 80, y0 - 40, x1 - x0 + 160, y1 - y0 + 90]}>{(pen) => pane(pen, side?.no ?? null, x0, x1, y0, y1, field, how ? 766 : undefined)}</Art>
          {!face && side && (
            <span className={css.place} style={{ left: (x0 + field) / 2 - 77 + (how ? 6 : 0), top: how ? y0 - 6 : y0 - 34 }}>
              <Crest team={side} size={how ? 200 : 184} />
            </span>
          )}
          <div className={css.line} style={{ left: field + 72, top: y0, width: x1 - field - 72 - (how ? 34 : 50), height: how ? 118 : y1 - y0 }}>
            <Who moment={moment} max={66} gone={kind === "wicket"} notes={how ? [] : moment.facts.map(({ label, value }) => `${value} ${label}`)} />
          </div>
          {how && (
            <div className={css.line} style={{ left: field + 44, top: 766, width: x1 - field - 44 - 62, height: 74 }}>
              <span className={css.how}>
                <Name forms={how} max={34} min={26} />
              </span>
              <Facts moment={moment} />
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** The word in two, and the blade that did it: whole for a moment, then the halves slip along the cut. */
const Cut = ({ x, y, scale, onError }: Place & { onError: () => void }) => (
  <>
    <div className={cn(css.layer, css.slam)}>
      {(["wicketLeft", "wicketRight"] as const).map((half) => (
        <div key={half} className={cn(css.layer, css[half])}>
          <Picture of={half} x={x} y={y} scale={scale} onError={onError} />
        </div>
      ))}
    </div>
    <div className={cn(css.layer, css.falls)}>
      <Art box={[x - 400, 60, 800, 660]}>
        {(pen) => {
          const [cx, m, y0, y1] = [x + 10 * scale, y - 172 * scale, y - 474 * scale, y + 130 * scale];
          return pen.blade(cx, y0, y1, 8 * scale, m);
        }}
      </Art>
    </div>
  </>
);

/** The ball leaves through the word, its trail behind it. */
const Flight = ({ x, y }: { x: number; y: number }) => (
  <div className={css.layer} style={{ transform: `translate(${x}px, ${y}px)` }}>
    <div className={cn(css.layer, css.trail)}>
      <Picture of="comet" />
    </div>
    <Art box={[-50, -50, 100, 100]} className={css.ballGoes} style={{ left: 1678, top: 54 }}>
      {(pen) => (
        <g transform="rotate(28)">
          <circle r={44} fill={pen.spot([[0, "#ff9a86"], [0.35, "#d8261f"], [1, "#4d0508"]], [0.36, 0.28, 0.85])} />
          <path d="M-15 -40.5Q9.7 0 -15 40.5M0.9 -43.1Q24.6 0 0.9 43.1" fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={3} strokeDasharray="5.7 4.4" />
          <circle r={43.2} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.5} />
        </g>
      )}
    </Art>
  </div>
);

// ---- the band over the bar ---------------------------------------------------------

/** Pictures of words on the band, and how large. */
const ON_BAND: Partial<Record<StingKind, [PictureName, number]>> = { four: ["four", 0.8], fifty: ["fifty", 0.8], free_hit: ["free_hit", 0.76], three_for: ["three_for", 0.92] };
const BAND = { x0: 172, x1: 1748, y0: 742, y1: 884, field: 398, cut: 1222 };

function Band({ kind, moment, face }: { kind: StingKind; moment: Moment; face: Face }) {
  const { word, usual, side, person, line } = moment;
  const { x0, x1, y0, y1, field, cut } = BAND;
  const [picture, scale] = ON_BAND[kind] ?? [];
  const { cast, onError } = useCast(usual && picture ? [picture] : []);
  const right = { left: cut + 36, width: x1 - cut - 104 };
  return (
    <>
      <div className={cn(css.layer, css.open)}>
        <Art box={[x0 - 80, y0 - 50, x1 - x0 + 160, y1 - y0 + 110]}>{(pen) => pane(pen, side?.no ?? null, x0, x1, y0, y1, field)}</Art>
        {person ? (
          <>
            <At x={right.left + 14} y={806} w={right.width} className={css.who}>
              <Name forms={nameForms(person.name)} max={56} min={34} />
            </At>
            <div className={cn(css.line, css.low)} style={{ left: right.left - 14, width: right.width, top: 816, height: 62 }}>
              {kind === "free_hit" ? (
                <span className={css.how}>
                  <Name forms={line} max={32} min={26} />
                </span>
              ) : (
                <>
                  {moment.figure && (
                    <span className={cn(css.figure, css.gold)}>
                      <Shine>{moment.figure.value}</Shine>
                    </span>
                  )}
                  {moment.figure?.note && <Counted text={moment.figure.note} />}
                  <Facts moment={moment} />
                </>
              )}
            </div>
          </>
        ) : (
          line[0] && (
            <At x={right.left + 4} y={828} w={right.width} className={css.who}>
              <Name forms={line} max={44} min={28} />
            </At>
          )
        )}
      </div>
      {face ? (
        <div className={cn(css.layer, css.along)}>{face({ x0: x0 + 22, x1: field - 14, y0: 640, y1: y1 - 3 })}</div>
      ) : (
        side && (
          <span className={cn(css.place, css.lands)} style={{ left: (x0 + field) / 2 - 88, top: 688 }}>
            <Crest team={side} size={212} />
          </span>
        )
      )}
      <div className={cn(css.layer, css.slam)} style={{ transformOrigin: "812px 800px" }}>
        {cast ? <Picture of={picture!} x={818} y={864} scale={scale} onError={onError} /> : <Title text={word} x={818} y={852} w={730} max={132} />}
      </div>
      <div className={cn(css.layer, css.falls)}>
        <Art box={[cut - 120, y0 - 40, 240, y1 - y0 + 80]}>{(pen) => pen.blade(cut, y0 - 20, y1 + 14, 5, (y0 + y1) / 2)}</Art>
      </div>
    </>
  );
}

// ---- whose it was ------------------------------------------------------------------

/** The name, and at the end of the line what they have made of it: in gold, but for somebody who is out. */
function Who({ moment: { person, figure, line }, max, gone, notes }: { moment: Moment; max: number; gone: boolean; notes: string[] }) {
  const under = [...(figure?.note ? [figure.note] : []), ...notes];
  return (
    <>
      <span className={css.who}>
        <Name forms={person ? nameForms(person.name) : line} max={person ? max : 48} min={34} />
      </span>
      {figure && (
        <span className={cn(css.figure, css.grandFigure, !gone && css.gold)}>
          <Shine>{figure.value}</Shine>
        </span>
      )}
      {under.length > 0 && (
        <span className={css.notes}>
          {under.slice(0, 2).map((text) => (
            <Counted key={text} text={text} />
          ))}
        </span>
      )}
    </>
  );
}

const Facts = ({ moment: { facts } }: { moment: Moment }) => (
  <span className={css.few}>
    {facts.map(({ label, value }) => (
      <Counted key={label} text={`${value} ${label}`} />
    ))}
  </span>
);

/** "28 balls": the number stands out. */
const Counted = ({ text }: { text: string }) => {
  const [number, ...words] = text.split(" ");
  return (
    <span className={css.counted}>
      <b>{number}</b> {words.join(" ")}
    </span>
  );
};
