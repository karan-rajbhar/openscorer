"use client";

import type { CSSProperties, ReactNode } from "react";
import type { Match, MatchTeam } from "~/lib/match-types";
import type { Forms, PersonMark } from "../parts";
import { nameForms, personMark, teamMarks, useOccasion, withCodes, type MatchSide } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { Painted } from "./canvas";
import { useMoves } from "./change";
import { useAir, type Dye } from "./colours";
import { Plate, type Field } from "./fields";
import { Medal } from "./medal";
import { TeamName } from "./names";
import { Narrow } from "./narrow";
import { paintBelt, paintCurtain, paintLens, paintVersus } from "./opener-paint";
import css from "./opener.module.css";
import type { Shape } from "./paint";
import { Photo } from "./photo";

/** Where a name stands, and the photo over it. */
const BELT = { y: 588, h: 232 };
const BELTS: readonly [Shape, Shape] = [
  { ...BELT, left: { x: -40 }, right: { mid: 806, lean: 84 }, round: 2 },
  { ...BELT, left: { mid: 1114, lean: 84 }, right: { x: 1960 }, round: 2 },
];
const FRAMES: readonly [Shape, Shape] = [
  { y: 172, h: 416, left: { x: 214 }, right: { mid: 626, lean: 96 }, round: 4 },
  { y: 172, h: 416, left: { mid: 1294, lean: 96 }, right: { x: 1706 }, round: 4 },
];

/** Before the match: both sides' silk meets, and between them there is clean air. */
export function Opener({ state, match }: OverlayElementProps["matchIntro"]) {
  const air = useAir();
  const moves = useMoves();
  const { event, round, venue, day, time, toss } = useOccasion(state, match);
  const sides = teamMarks(state);
  const dyes = [air.side(1), air.side(2)] as const;
  const faces = [faceOf(match, match?.team1), faceOf(match, match?.team2)];
  const photos = [useImageFallback(faces[0]?.photo ?? null), useImageFallback(faces[1]?.photo ?? null)];
  // Only one of them with a face looks like a mistake.
  const both = photos.every((p) => p.show);
  // A ground with a long name can do without its town.
  const where = venue && [venue, venue.replace(/,[^,]*$/, "")];
  const about = [...line("ink", where, 40, 780), ...line("pearl", day, 40, 520), ...hour(time)];
  const won: Field[] = toss ? [{ mat: about.length ? "pearl" : "ink", node: <Narrow forms={withCodes(state, toss)} size={34} least={26} wide={96} narrow={78} hug={about.length > 1 ? 900 : 1200} className={css.toss} /> }] : [];
  return (
    <div className={css.opener} data-still={moves ? undefined : ""}>
      <span className={css.lens}>
        <Painted width={1920} height={1080} paint={paintLens} from={{ ink: air.material("ink"), lamp: air.lamp, one: dyes[0], two: dyes[1] }} />
      </span>
      {dyes.map((dye, i) => (
        <span key={i} className={css.curtain} data-side={i + 1}>
          <Painted width={1920} height={1080} paint={paintCurtain} from={{ dye, back: i === 1 }} />
        </span>
      ))}
      {sides.map((side, i) => (
        <Side key={side.no} side={side} dye={dyes[i]!}>
          {both && <Face person={faces[i]!} onError={photos[i]!.onError} shape={FRAMES[i]!} ground={dyes[i]!.silk} />}
        </Side>
      ))}
      <span className={css.versus}>
        <Painted width={192} height={192} pad={40} paint={paintVersus} from={{ ink: air.material("ink"), lamp: air.lamp }} />
        <span>v</span>
      </span>
      <Middle rows={[[...line("ink", event, 38, 760), ...line("pearl", round, 38, 560)]]} heights={[80]} style={{ top: 52 }} />
      {won.length && about.length ? <Middle rows={[about, won]} heights={[98, 60]} style={{ bottom: 46 }} /> : <Middle rows={[[...about, ...won]]} heights={[104]} style={{ bottom: 70 }} />}
    </div>
  );
}

const line = (mat: Field["mat"], text: Forms | null, size: number, hug: number): Field[] =>
  text ? [{ mat, node: <Narrow forms={text} size={size} least={26} wide={98} narrow={76} hug={hug} className={css.line} /> }] : [];

/** When it begins is the largest figure on the plate. */
const hour = (time: string | null): Field[] => (time ? [{ mat: "call", node: <b className={css.time}>{time}</b> }] : []);

const Middle = ({ rows, heights, style }: { rows: Field[][]; heights: number[]; style: CSSProperties }) =>
  rows[0]!.length > 0 && (
    <span className={css.middle} style={style}>
      <Plate leans="both" rows={rows} heights={heights} />
    </span>
  );

/** A player of a side who has a photo, the captain first. */
function faceOf(match: Match | null, team: MatchTeam | null | undefined): PersonMark | null {
  const seen = (team?.team_players ?? []).filter((p) => p.user?.avatar_url);
  const one = seen.find((p) => p.role_in_team === "captain") ?? seen[0];
  return one ? personMark(match, one.user_id, one.user?.full_name) : null;
}

const Face = ({ person, onError, shape, ground }: { person: PersonMark; onError: () => void; shape: Shape; ground: string }) => (
  <>
    <Photo src={person.photo!} onError={onError} shape={shape} ground={ground} />
    <span className={css.who}>
      <Narrow forms={nameForms(person.name)} size={30} least={24} wide={96} narrow={76} hug={320} />
    </span>
  </>
);

/** The crest over the name; with a photo it is that, and the crest stands beside it. */
function Side({ side, dye, children }: { side: MatchSide; dye: Dye; children: ReactNode }) {
  return (
    <div className={css.side} data-side={side.no}>
      <span className={css.belt}>
        <Painted x={side.no === 1 ? -20 : 1040} y={BELT.y} width={900} height={BELT.h} pad={36} paint={paintBelt} from={{ shape: BELTS[side.no - 1]!, dye }} />
      </span>
      {children && <span className={css.top}>{children}</span>}
      <span className={css.medal} data-small={children ? "" : undefined}>
        <Medal team={side} size={children ? 176 : 392} />
      </span>
      <span className={css.name} style={{ top: BELT.y, height: BELT.h, color: dye.on }}>
        <TeamName name={side.name} code={side.code} size={114} align="center" />
      </span>
    </div>
  );
}
