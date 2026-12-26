"use client";

/**
 * Before the match: two fields of enamel, the great blade between them and
 * the v where it crosses the middle. Over them the occasion; under them,
 * where the score will stand, the ground, the hour and the day. Where both
 * sides have somebody with a photo, one of each stands at the outer edge.
 */

import type { Match } from "~/lib/match-types";
import type { PersonMark, SideNo } from "../parts";
import { personMark, teamMarks, useOccasion, withCodes, type MatchSide } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { Plate, Wing } from "./bar";
import { g, inkOf } from "./colours";
import { Crest } from "./crest";
import { Art, enamel, slab, type Pen } from "./draw";
import { pane, Photo } from "./event-art";
import css from "./gold.module.css";
import { At, inTwo, Name, Shine } from "./letters";
import { Root } from "./root";
import { SponsorPlate } from "./sponsor";

const FIELD = { y0: 250, y1: 812, mid: 531 };

export function MatchIntro({ state, match, sponsor }: OverlayElementProps["matchIntro"]) {
  const sides = teamMarks(state);
  const occasion = useOccasion(state, match);
  const [one, two] = [faceOf(match, 1), faceOf(match, 2)];
  const [left, right] = [useImageFallback(one?.photo), useImageFallback(two?.photo)];
  const faces = left.show && right.show;
  return (
    <Root label={`${sides[0].name} v ${sides[1].name}`}>
      <div className={css.dim} />
      <div className={css.fromLeft}>
        <Field side={sides[0]} at="left" face={faces ? one : null} onError={left.onError} />
      </div>
      <div className={css.fromRight}>
        <Field side={sides[1]} at="right" face={faces ? two : null} onError={right.onError} />
      </div>
      <div className={css.falls}>
        <Art box={[760, 180, 400, 710]}>
          {(pen) => (
            <>
              <path d={slab(944, 988, FIELD.y0, FIELD.y1)} opacity={0.5} filter={pen.soft(14)} />
              {pen.double(949, FIELD.y0, FIELD.y1, -1, { w: 0, gap: 7, hair: 2, fill: pen.gold(FIELD.y0, FIELD.y1) })}
              {pen.double(971, FIELD.y0, FIELD.y1, 1, { w: 0, gap: 7, hair: 2, fill: pen.gold(FIELD.y0, FIELD.y1) })}
              {pen.blade(960, FIELD.y0 - 34, FIELD.y1 + 34, 8)}
            </>
          )}
        </Art>
      </div>
      <div className={css.pops}>
        <Art box={[840, 420, 240, 230]}>
          {(pen) => (
            <>
              <path d={slab(888, 1032, 470, 608)} opacity={0.6} filter={pen.soft(9)} />
              {pen.double(890, 463, 599, -1, { w: 4, gap: 4.4, hair: 1.6, fill: pen.gold(463, 599) })}
              {pen.double(1030, 463, 599, 1, { w: 4, gap: 4.4, hair: 1.6, fill: pen.gold(463, 599) })}
              <path d={slab(889, 1031, 463, 599)} fill={pen.edge(870, 1050, 1)} />
              <path d={slab(890, 1030, 466, 596)} fill={pen.down(466, 596, [[0, g("ball-0")], [0.3, g("ball-1")], [1, g("night")]])} />
            </>
          )}
        </Art>
        <At x={961} y={558} to="middle" className={css.vee}>
          <Shine>v</Shine>
        </At>
      </div>
      <Occasion {...occasion} />
      <Foot {...occasion} toss={occasion.toss ? withCodes(state, occasion.toss) : null} />
      {sponsor && (
        <div className={css.fromRight}>
          <SponsorPlate sponsor={sponsor} />
        </div>
      )}
    </Root>
  );
}

/** Who stands for a side: its captain first; null where nobody there has a photo. */
function faceOf(match: Match | null, no: SideNo): PersonMark | null {
  const team = match?.[`team${no}`];
  const squad = (team?.team_players ?? []).filter((p) => p.user?.avatar_url);
  const captain = (p: (typeof squad)[number]) => p.role_in_team === "captain" || p.user_id === team?.captain_id;
  const who = squad.find(captain) ?? squad.find((p) => p.is_playing_xi) ?? squad[0];
  return who ? personMark(match, who.user_id, who.user?.full_name, no) : null;
}

function Field({ side, at, face, onError }: { side: MatchSide; at: "left" | "right"; face: PersonMark | null; onError: () => void }) {
  const left = at === "left";
  const [first, ...rest] = side.name.length > 24 ? inTwo(side.name) : side.name.split(" ");
  const lines = rest.length ? [first!, rest.join(" ")] : [side.name];
  // Everything stands around these: the middle of the field, or of what a photo leaves of it.
  const [crest, words, width] = face ? (left ? [722, 632, 372] : [1256, 1108, 340]) : left ? [474, 474, 640] : [1446, 1446, 640];
  const frame = left ? { x0: 170, x1: 516 } : { x0: 1404, x1: 1750 };
  return (
    <>
      <Art box={left ? [0, 220, 1130, 640] : [790, 220, 1130, 640]}>
        {(pen) => ground(pen, side.no, left, crest)}
      </Art>
      {face && <Photo person={face} {...frame} y0={190} y1={FIELD.y1 - 3} onError={onError} />}
      <span className={css.landing} style={{ left: crest - 200, top: face ? 268 : 202, width: 400 }}>
        <Crest team={side} size={face ? 300 : 440} />
      </span>
      <div style={{ color: inkOf(side.no)("ink") }}>
        {lines.length > 1 && (
          <At x={words - width / 2} y={face ? 646 : 690} w={width} className={css.firstWord}>
            <Name forms={lines[0]!} max={face ? 34 : 42} min={24} wide={96} />
          </At>
        )}
        <At x={words - width / 2} y={face ? 726 : lines.length > 1 ? 780 : 754} w={width} className={css.lastWord}>
          <Name forms={lines.at(-1)!} max={face ? 82 : 108} min={36} wide={92} />
        </At>
      </div>
    </>
  );
}

/** Enamel from the edge of the picture to the blade; it stays strong down to its foot. Lights fall along the cut. */
const ground = (pen: Pen, side: SideNo, left: boolean, crest: number) => {
  const { y0, y1, mid } = FIELD;
  const [x0, x1] = left ? [-300, 960] : [960, 2220];
  const d = slab(x0, x1, y0, y1);
  return (
    <>
      <path d={slab(x0, x1, y0 + 14, y1 + 14)} opacity={0.5} filter={pen.soft(12)} />
      <path d={slab(x0, x1, y0 - 2, y1 + 2)} fill={g("gap")} />
      {enamel(pen, side, x0, x1, y0, y1)}
      <path d={d} fill={pen.round(crest, 400, 520, [[0, "#fff", 0.2], [0.5, "#fff", 0.07], [1, "#fff", 0]])} />
      {[[-300, 64], [-180, 128], [40, 178], [256, 48], [336, 96]].map(([dx, w]) => (
        <path key={dx} d={slab(crest + dx! - 60, crest + dx! + w! - 60, y0, y1)} fill={pen.down(y0, y1, [[0, "#fff", 0.2], [0.45, "#fff", 0.05], [0.7, "#fff", 0]])} clipPath={pen.clip(d)} />
      ))}
      <path d={slab(x0, x1, y0, y0 + 5, mid)} fill={pen.down(y0, y0 + 5, [[0, "#fff", 0.5], [1, "#fff", 0.08]])} />
      <path d={slab(x0, x1, y1 - 3, y1, mid)} fill={pen.keel(0, 1920, [0.22, 0.78])} />
    </>
  );
};

/** Which match this is, over the fields. */
function Occasion({ event, round }: { event: string | null; round: string | null }) {
  const lines = [event, round].filter((l) => l !== null);
  if (!lines.length) return null;
  // As wide as its words want, about.
  const half = Math.min(420, Math.max(230, Math.max(lines[0]!.length * 15, (lines[1]?.length ?? 0) * 9) + 70));
  return (
    <div className={css.comesDown}>
      <Art box={[960 - half - 80, 30, half * 2 + 160, 180]}>{(pen) => pane(pen, null, 960 - half, 960 + half, 64, 162)}</Art>
      <At x={960 - half + 40} y={lines[1] ? 111 : 128} w={half * 2 - 80} className={css.event}>
        <Name forms={lines[0]!} max={46} min={28} wide={88} />
      </At>
      {lines[1] && (
        <At x={960 - half + 40} y={148} w={half * 2 - 80} className={css.round}>
          <Name forms={lines[1]} max={27} min={22} wide={88} />
        </At>
      )}
    </div>
  );
}

/** Where the score will stand: the ground, the hour, the day; before anything of it is known, nothing. */
function Foot({ venue, day, time, toss }: { venue: string | null; day: string | null; time: string | null; toss: string[] | null }) {
  const [hour, half] = time?.split(" ") ?? [];
  const words = [venue, day].filter((l) => l !== null);
  if (venue && day && hour) {
    return (
      <div className={css.comesUp}>
        <Wing side={1} at="left" rows={false} field={208} />
        <Wing side={2} at="right" rows={false} field={208} />
        <Plate side={null} line={!!toss} />
        <At x={256} y={1008} w={424} className={css.where}>
          <Name forms={venue} max={34} min={24} />
        </At>
        <At x={1240} y={1008} w={424} className={css.where}>
          <Name forms={day} max={34} min={24} />
        </At>
        <At x={962} y={toss ? 993 : 1016} to="middle" className={css.hour}>
          <b>
            <Shine>{hour}</Shine>
          </b>
          {half}
        </At>
        {toss && (
          <At x={728} y={1033} w={452} className={css.sentence}>
            <Name forms={toss} max={26} min={22} />
          </At>
        )}
      </div>
    );
  }
  const text = toss?.[0] ?? words.join(", ");
  if (!text) return null;
  return (
    <div className={css.comesUp}>
      <Art box={[380, 900, 1160, 170]}>{(pen) => pane(pen, null, 460, 1460, 946, 1040)}</Art>
      <At x={510} y={1007} w={900} className={css.where}>
        <Name forms={text} max={38} min={26} />
      </At>
    </div>
  );
}
