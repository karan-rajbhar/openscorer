"use client";

import type { CSSProperties, ReactNode } from "react";
import { useImageFallback } from "../shared/use-image-fallback";
import { momentOf, nameForms, type MatchSide, type Moment } from "../shared";
import type { OverlayElementProps, StingKind } from "../types";
import { Painted } from "./canvas";
import { useMoves } from "./change";
import { useAir, type Dye } from "./colours";
import { Plate, type Field } from "./fields";
import { Medal } from "./medal";
import { Narrow } from "./narrow";
import { outline, veil, type Shape } from "./paint";
import { above, paintBall, paintBurst, paintFrame, paintFront, paintRear, paintTrail, paintWord, type Way } from "./wave";
import css from "./sting.module.css";

/** A four comes twenty times in a match: it and what comes in between stay at the foot of the picture. */
const LOW: readonly StingKind[] = ["four", "free_hit"];

export function Sting(props: OverlayElementProps["sting"]) {
  const air = useAir();
  const moves = useMoves();
  const moment = momentOf(props);
  const { kind, layout } = props;
  const way: Way = LOW.includes(kind) ? "along" : kind === "wicket" ? "down" : "up";
  const dye = air.side(moment.side?.no ?? null);
  const Form = way === "along" ? Band : Wave;
  return (
    <div className={css.sting} data-place={layout} data-way={way} data-still={moves ? undefined : ""}>
      <span className={css.dusk} />
      <div className={css.scene}>
        <div className={css.all}>
          <Form moment={moment} way={way} dye={dye} />
          <span className="sr-only">{moment.word}</span>
        </div>
      </div>
    </div>
  );
}

interface FormProps {
  moment: Moment;
  way: Way;
  dye: Dye;
}

const GLOW: Record<Way, string> = { up: "1050px 260px", down: "820px 320px", along: "900px 800px" };

function Wave({ moment, way, dye }: FormProps) {
  const down = way === "down";
  // One long word goes on under the ball.
  const long = /^\S{5,}$/.test(moment.word) && !moment.word.includes("-");
  const word = down ? { x0: 124, x1: 1350, high: 310 } : { x0: 600, x1: long ? 1800 : 1690, high: long ? 240 : 430 };
  const ball = { x: 1722, y: 208, r: 98 };
  return (
    <>
      <span className={css.glow} style={{ background: `radial-gradient(1100px 620px at ${GLOW[way]}, ${veil(dye.live, 0.5)}, transparent)` }} />
      {!down && (
        <span className={css.trail}>
          <Painted x={700} y={20} width={1100} height={330} paint={paintTrail} from={{ from: [820, 250], over: [1090, 120, 1420, 70], to: [ball.x, ball.y], r: ball.r }} />
        </span>
      )}
      <span className={css.rear}>
        <Painted x={-80} y={60} width={2080} height={930} paint={paintRear} from={{ way, dye }} />
      </span>
      <div className={css.whole} style={{ clipPath: `path("${above(way)}")` }}>
        <span className={css.word}>
          <Painted x={word.x0 - 60} y={120} width={word.x1 - word.x0 + 160} height={680} letters paint={paintWord} from={{ way, dye, text: moment.word, ...word }} />
        </span>
        <Who moment={moment} dye={dye} down={down} />
      </div>
      <span className={css.front}>
        <Painted x={-80} y={440} width={2080} height={560} paint={paintFront} from={{ way, dye }} />
      </span>
      {!down && (
        <>
          <span className={css.burst} style={{ left: ball.x - 420, top: ball.y - 240 }}>
            <Painted width={600} height={600} paint={paintBurst} from={{ r: 300, colour: dye.live }} />
          </span>
          <span className={css.ball}>
            <Painted className={css.arc} x={ball.x - 140} y={ball.y - 140} width={280} height={300} paint={paintBall} from={{ ...ball, thread: dye.live }} />
          </span>
        </>
      )}
      <Said moment={moment} out={down} className={css.said!} />
    </>
  );
}

function Band({ moment, way, dye }: FormProps) {
  const ball = { x: 1782, y: 736, r: 62 };
  const end = moment.word.length > 5 ? 1000 : 850;
  return (
    <>
      <span className={css.rear}>
        <Painted x={-80} y={640} width={2080} height={350} paint={paintRear} from={{ way, dye }} />
      </span>
      <div className={css.whole} style={{ clipPath: `path("${above(way)}")` }}>
        <span className={css.word}>
          <Painted x={240} y={560} width={900} height={400} letters paint={paintWord} from={{ way, dye, text: moment.word, x0: 306, x1: end, high: 186 }} />
        </span>
      </div>
      <span className={css.front}>
        <Painted x={-80} y={740} width={2080} height={240} paint={paintFront} from={{ way, dye }} />
      </span>
      <span className={css.ring}>
        <Round moment={moment} />
      </span>
      <span className={css.ball}>
        <Painted x={ball.x - 100} y={ball.y - 100} width={200} height={220} paint={paintBall} from={{ ...ball, thread: dye.live }} />
      </span>
      <Said moment={moment} low className={css.said!} style={{ left: end + 44 }} />
    </>
  );
}

const Round = ({ moment: { side } }: { moment: Moment }) => side && <Medal team={side} size={210} />;

// ---- who -------------------------------------------------------------------------

const FRAME: Record<"left" | "right", Shape> = {
  left: { y: 214, h: 560, left: { x: 128, round: 4 }, right: { mid: 524, lean: 104 }, round: 6 },
  right: { y: 190, h: 610, left: { mid: 1408, lean: 108 }, right: { x: 1792, round: 4 }, round: 6 },
};

/** Their photo sunk into the wave; without one the crest of their side does so. */
function Who({ moment: { person, side }, dye, down }: { moment: Moment; dye: Dye; down: boolean }) {
  const img = useImageFallback(person?.photo ?? null);
  if (!img.show) return side && <Crest side={side} down={down} />;
  const shape = FRAME[down ? "right" : "left"];
  const [x, width] = down ? [1354, 438] : [128, 448];
  const edge = (over: boolean) => <Painted x={x} y={shape.y} width={width} height={shape.h} pad={40} paint={paintFrame} from={{ shape, over }} />;
  return (
    <span className={css.who}>
      {edge(false)}
      <span className={css.whole} style={{ clipPath: `path("${outline(shape)}")` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={person!.photo!} alt="" onError={img.onError} className={css.photo} data-out={down ? "" : undefined} style={{ left: x + width / 2 - shape.h / 2, top: shape.y, width: shape.h, height: shape.h, background: dye.silk }} />
      </span>
      {edge(true)}
    </span>
  );
}

const Crest = ({ side, down }: { side: MatchSide; down: boolean }) => (
  <span className={css.who}>
    <span className={css.crest} style={{ left: down ? 1390 : 124 }}>
      <Medal team={side} size={400} />
    </span>
  </span>
);

// ---- what is said of it ------------------------------------------------------------

const SMALL = /^(c|b|c&b|st|lbw|run|out|not|hit|wicket|retired|hurt|sub|and|&|bowled|caught|stumped|obstructing|the|field|timed|handled|ball)$/i;

/** "c Moss b Khan": the names in capitals, what is between them quieter. */
const HowOut = ({ text }: { text: string }) =>
  text.split(" ").map((word, i) =>
    SMALL.test(word) ? (
      <span key={i} className={css.small}>
        {word}{" "}
      </span>
    ) : (
      `${word} `
    ),
  );

/** `out`: of a wicket. `low`: beside the word, with less room. */
function Said({ moment: { person, figure, line, facts }, out = false, low = false, className, style }: { moment: Moment; out?: boolean; low?: boolean; className: string; style?: CSSProperties }) {
  const name: Field | null = person && { mat: "ink", node: <Narrow forms={nameForms(person.name)} size={low ? 48 : 56} least={low ? 36 : 40} wide={96} narrow={76} hug={low ? (facts.length ? 310 : 390) : 620} className={css.name} /> };
  const made: Field | null = figure && {
    mat: "pearl",
    node: (
      <>
        <b className={css.figure}>{figure.value}</b>
        {figure.note && <span className={css.note}>{figure.note}</span>}
      </>
    ),
  };
  const counts: ReactNode = facts.map((f) => (
    <span key={f.label} className={css.count}>
      <b>{f.value}</b> <span>{f.label}</span>
    </span>
  ));
  const how: Field | null = line.length ? { mat: "pearl", node: <Narrow forms={line} size={34} least={26} wide={96} narrow={76} hug={760} className={css.how}>{(text) => (out ? <HowOut text={text} /> : text)}</Narrow> } : null;
  const isField = (f: Field | null): f is Field => f !== null;
  const count = (mat: Field["mat"]): Field | null => (facts.length ? { mat, node: counts } : null);
  // How somebody was out takes a row of its own.
  const rows = made && how ? [[name, made], [how, out ? count("ink") : null]] : [[name, made, count("call"), how]];
  const said = rows.map((row) => row.filter(isField)).filter((row) => row.length);
  if (!said.length) return null;
  return (
    <span className={className} style={style}>
      <Plate rows={said} heights={said.length > 1 ? (low ? [80, 62] : [92, 74]) : [low ? 88 : 96]} />
    </span>
  );
}
