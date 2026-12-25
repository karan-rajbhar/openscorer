"use client";

/**
 * Before the match: one band climbs across the night, the two sides in their
 * enamel, and a crease of light where they meet. Where both have a player
 * with a photo these stand at its ends; else the crests carry it.
 */

import type { Match } from "~/lib/match-types";
import type { PersonMark, SideNo } from "../parts";
import { Fit } from "../shared/fit";
import { personMark, teamMarks, type MatchSide } from "../shared/marks";
import { useOccasion, type Occasion } from "../shared/occasion";
import { useImageFallback } from "../shared/use-image-fallback";
import type { SponsorItem } from "../../types";
import type { OverlayElementProps } from "../types";
import { el, paint } from "./colour";
import { Crest } from "./crest";
import styles from "./electric.module.css";
import { Climb, climbed, Comes, Cup, Dash, Night } from "./event-art";
import { Letters, On, Rows } from "./letters";
import { Art, at, Band, Enamel, Lean, Shadow } from "./material";
import { Frame } from "./photo";
import { Shout } from "./shout";
import { Plaque } from "./sponsor";

/** The height at which an x counts, the band's own, and where the sides meet. */
const MID = 540;
const BAND = { y1: 292, y2: 772 } as const;
const SEAM = 958;
const x = (px: number, y: number) => at(px, y, MID);

/** A player of a side who has a photo: its captain, if they do. */
function faceOf(match: Match | null, no: SideNo): PersonMark | null {
  const seen = (match?.[`team${no}`]?.team_players ?? []).filter((p) => p.user?.avatar_url);
  const one = seen.find((p) => p.role_in_team === "captain") ?? seen[0];
  return one ? personMark(match, one.user_id, one.user?.full_name, no) : null;
}

export function Opener({ state, match, sponsor }: OverlayElementProps["matchIntro"]) {
  const sides = teamMarks(state);
  const occasion = useOccasion(state, match);
  const people = [faceOf(match, 1), faceOf(match, 2)] as const;
  const seen = [useImageFallback(people[0]?.photo ?? null).show, useImageFallback(people[1]?.photo ?? null).show];
  const faces = seen.every(Boolean);
  const [from, to] = faces ? [462, 1454] : [108, 1808];
  return (
    <Letters className={styles.event} aria-label="Before the match">
      <Night lights={[[1, 160, 960], [2, 1760, 960]]} />
      <Climb>
        <Comes how="shoots">
          <Half side={1} x1={from} x2={SEAM - 5} />
          <Art width={1920} height={1080}>
            <Dash x1={-60} x2={812} y={BAND.y1 - 18} h={4} colour={paint(1)("line")} opacity={0.95} />
            <Dash x1={60} x2={760} y={BAND.y2 + 16} h={4} colour={el("volt")} opacity={0.8} />
          </Art>
        </Comes>
        <Comes how="meets">
          <Half side={2} x1={SEAM + 5} x2={to} />
          <Art width={1920} height={1080}>
            <Dash x1={1000} x2={1440} y={BAND.y1 - 16} h={4} colour={el("volt")} opacity={0.8} />
            <Dash x1={1100} x2={1900} y={BAND.y2 + 22} h={5} colour={paint(2)("line")} opacity={0.95} />
          </Art>
        </Comes>
        <Comes how="falls" ms={300}>
          <Crease />
        </Comes>
      </Climb>
      {faces && people.map((person, i) => <Man key={i} person={person!} x1={i ? 1460 : 106} x2={i ? 1810 : 456} />)}
      {sides.map((side, i) => (
        <Side key={side.no} side={side} x1={i ? SEAM : from} x2={i ? to : SEAM} faces={faces} />
      ))}
      <Climb>
        <Comes how="strikes" ms={300}>
          <Art width={1920} height={1080}>
            <Shout word="V" x={SEAM - 88} y={614} size={226} stretch={100} side={null} />
          </Art>
        </Comes>
      </Climb>
      <Event occasion={occasion} />
      <When occasion={occasion} sponsor={sponsor} />
    </Letters>
  );
}

const Half = ({ side, x1, x2 }: { side: SideNo; x1: number; x2: number }) => (
  <Art width={1920} height={1080}>
    <Lean mid={MID}>
      <Shadow x1={x1} x2={x2} y1={BAND.y1 + 10} y2={BAND.y2 + 34} blur={18} opacity={0.6} />
      <Enamel
        side={side}
        x1={x1}
        x2={x2}
        {...BAND}
        lamp={side === 1 ? 760 : 1190}
        bend={0.68}
        streaks={side === 1 ? [[x1 + 60, 120, 0.13], [x1 + 200, 18, 0.13], [x2 - 115, 44, 0.13]] : [[x1 + 55, 90, 0.12], [x1 + 165, 16, 0.14], [x2 - 170, 90, 0.12]]}
      />
    </Lean>
  </Art>
);

/** The light where the two meet. */
const Crease = () => (
  <Art width={1920} height={1080}>
    <Lean mid={MID}>
      <Band across x1={SEAM - 70} x2={SEAM + 70} {...BAND} stops={[[0, el("volt"), 0], [0.5, el("volt"), 0.42], [1, el("volt"), 0]]} />
      <Band x1={SEAM - 5} x2={SEAM + 5} y1={BAND.y1 - 26} y2={BAND.y2 + 26} stops={[[0, el("volt"), 0], [0.16, el("volt")], [0.5, "#fff"], [0.84, el("volt")], [1, el("volt"), 0]]} />
    </Lean>
  </Art>
);

const Man = ({ person, x1, x2 }: { person: PersonMark; x1: number; x2: number }) => (
  <Comes how="rises" ms={240}>
    <Climb>
      <Art width={1920} height={1080}>
        <Lean mid={MID}>
          <Shadow x1={x1 + 6} x2={x2 + 10} y1={BAND.y1} y2={BAND.y2 + 34} blur={16} opacity={0.55} />
        </Lean>
      </Art>
    </Climb>
    <Frame person={person} x1={x1} x2={x2} y1={BAND.y1 - 30} y2={BAND.y2 + 24} rise={0} mid={MID} bend={climbed} closed rim={paint(person.side)("line")} scale={1.8} />
  </Comes>
);

/** "Riverside Rangers": the last word large and what is before it small. Not of "Hill Road CC": there no word says it alone. */
function split(name: string): [small: string, large: string] | null {
  const words = name.split(" ");
  const large = words.at(-1)!;
  const small = words.slice(0, -1).join(" ");
  return large.length < 4 || small.length > 24 || /^(club|cricket|team|juniors?|women)$/i.test(large) ? null : [small, large];
}

/** A side's crest and name in the middle of its half. Both names are as wide as each other. */
function Side({ side, x1, x2, faces }: { side: MatchSide; x1: number; x2: number; faces: boolean }) {
  // A little away from the V.
  const cx = (x1 + x2) / 2 + (side.no === 1 ? -16 : 16);
  const width = faces ? 340 : 500;
  const crest = faces ? 272 : 344;
  const [px, py] = climbed([x(cx, faces ? 412 : 380), faces ? 412 : 380]);
  const parts = split(side.name);
  return (
    <>
      <Comes how="rises" ms={200}>
        <Crest team={side} size={crest} style={{ position: "absolute", left: px - crest * 0.4675, top: py - crest / 2 }} />
      </Comes>
      <Climb>
        <Comes how="wipes" ms={360}>
          <div style={{ color: paint(side.no)("on") }}>
            {parts ? (
              <span className={styles.sidename} style={{ left: x(cx, 690) - width / 2, width, bottom: 1080 - (faces ? 726 : 744) }}>
                <Fit forms={parts[0]} max={faces ? 44 : 50} min={24} className={styles.above} />{" "}
                <Fit forms={parts[1]} max={faces ? 122 : 132} min={40} className={styles.head} />
              </span>
            ) : (
              <span className={styles.layer} style={{ left: x(cx, 656) - width / 2, top: faces ? 566 : 588 }}>
                <Rows forms={[side.name]} width={width} height={faces ? 176 : 166} max={faces ? 84 : 100} min={26} most={3} className={styles.head} />
              </span>
            )}
          </div>
        </Comes>
      </Climb>{" "}
    </>
  );
}

/** Which match this is, upper left. */
function Event({ occasion: { event, round } }: { occasion: Occasion }) {
  const title = event ?? round;
  if (!title) return null;
  return (
    <Comes how="wipes" ms={400}>
      <span className={styles.cup}>
        <Cup size={150} />
      </span>
      <On x={232} y={event && round ? 112 : 134} width={980} style={{ color: "#fff" }}>
        <Fit forms={title} max={60} min={34} className={styles.head} style={{ flex: "1 1 0" }} />
      </On>{" "}
      {event && round && (
        <span className={styles.tag} data-live="" style={{ left: 224, top: 130, height: 48 }}>
          <span className={styles.name} style={{ fontSize: Math.max(24, Math.min(32, 1100 / round.length)), lineHeight: "48px" }}>
            {round}
          </span>
        </span>
      )}{" "}
    </Comes>
  );
}

/** One strip, lower right: who pays for it, when, and where; and once the toss is won, that instead of the day. */
function When({ occasion: { time, day, venue, toss }, sponsor }: { occasion: Occasion; sponsor: SponsorItem | null }) {
  const lines = (toss ? [venue, toss] : [day, venue]).filter((t): t is string => !!t);
  if (!time && !lines.length && !sponsor) return null;
  return (
    <Comes how="wipes" ms={440}>
      <span className={styles.when}>
        {sponsor && <Plaque sponsor={sponsor} height={112} width={250} plain />}{" "}
        {time && (
          <span className={styles.hour}>
            <b className={styles.num}>{time}</b>
          </span>
        )}{" "}
        {!!lines.length && (
          <span className={styles.place}>
            {lines.map((text, i) => (
              <span key={text} className={i || lines.length === 1 ? styles.name : styles.lab} style={{ fontSize: Math.max(24, Math.min(i || lines.length === 1 ? 40 : 34, 1560 / text.length)) }}>
                {text}{" "}
              </span>
            ))}
          </span>
        )}
        <i data-slat="a" />
        <i data-slat="b" />
      </span>
    </Comes>
  );
}
