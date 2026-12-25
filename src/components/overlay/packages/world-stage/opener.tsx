"use client";

/**
 * Before the match: the bar's own ribbon, nearly twice its size, with both
 * sides on it; behind its plate the rose rises like the sun over a horizon.
 * Under it hang when and where, the toss, and whose sponsor it is.
 */
import type { CSSProperties, ReactNode } from "react";
import type { Match, TeamPlayer } from "~/lib/match-types";
import { cn } from "~/lib/utils";
import type { TeamMark } from "../parts";
import { teamMarks, useOccasion } from "../shared";
import type { OverlayElementProps } from "../types";
import { footOf, linesOf, paintFan } from "./bar";
import { drawBloom, drawNight } from "./bloom";
import { Medallion } from "./emblems";
import { Lit, Name } from "./letters";
import { useMotion } from "./live";
import o from "./opener.module.css";
import { Art, arched, box, clear, enamel, fill, gradient, lacquer, line, pearl, radial, SHADE, shadow, silk, within, type Pen, type Place } from "./paint";
import { drawRose, runInk, smooth } from "./rose";
import { SponsorMark } from "./sponsor";
import s from "./stage.module.css";
import { inLight, useTheme, type Theme } from "./theme";
import { useWindow, Window } from "./window";

/** The ribbon's upper edge, its height and foot, and the middle of what stands on it. */
const Y = 632;
const H = 172;
const FOOT = Y + H;
const MIDDLE = Y + 82;
const MID = 960;
const HALF = 176;
/** Where the vivid band begins on the plate. */
const BAND = FOOT - 58;
const ENDS = [188, 1732] as const;

const paintGround = (g: Pen, c: Theme) => drawNight(g, c, { x: MID, y: Y, reach: 980, run: `${clear(c.blaze1, 0.62)} 0%, ${clear(c.blaze2, 0.45)} 45%, ${clear(c.blaze2, 0)} 100%` }, false);

function paintDawn(g: Pen, { c, place }: { c: Theme; place: Place }): void {
  drawBloom(g, { x: MID, y: Y + 42, petals: 36, radius: 1180, loose: 345, to: 800, fly: 110, turn: 0.9, thin: 0.9, lit: c.lit, shade: c.shade, dawn: true }, [0, 14], place);
  fill(g, box(600, Y - 340, 720, 400), radial(g, MID, Y + 10, 330, "#fffffff2 0%, #ffe1c073 50%, #ff9ac000 100%"), 0.8);
}

function paintRibbon(g: Pen, { c }: { c: Theme }): void {
  const all = box(-60, Y, 2040, H);
  shadow(g, all, clear(SHADE, 0.7), 22, 14);
  fill(g, all, pearl(g, Y, H));
  within(g, all, () => {
    silk(g, [0, Y, 1920, H], [MID, MIDDLE], 190, c, () => 0.24);
    paintFan(g, { x: ENDS[0], y: MIDDLE, r: 134, names: 1, main: c.main1, trim: c.trim1 });
    paintFan(g, { x: ENDS[1], y: MIDDLE, r: 134, names: -1, main: c.main2, trim: c.trim2 });
    // The petals beside the plate.
    const ink = runInk(c.lit, c.shade);
    drawRose(g, {
      x: MID,
      y: MIDDLE,
      petals: 38,
      radius: 640,
      from: 1,
      box: [300, Y, 1620, FOOT],
      edge: { width: 1.2, alpha: 0.7 },
      veins: 2,
      paint: ({ x }) => {
        const out = Math.abs(x - MID) - HALF + 24;
        return out > 106 ? null : { ink, at: Math.min(1, 0.08 + (0.86 * Math.max(0, out)) / 104 + 0.2 * smooth(84, 108, out)), more: 0.1, alpha: 1 - smooth(54, 110, out) * 0.88 };
      },
    });
  });
  fill(g, all, gradient(g, 0, Y, 0, FOOT, "#ffffff38 0%, #ffffff00 30%, #0b144600 62%, #0b144629 100%"));
  fill(g, box(0, Y, 1920, 3), "#ffffff");
  fill(g, box(0, FOOT - 9, 1920, 1.5), "#ffffff");
  for (const [x, colour] of [[0, footOf(c.main1, c.trim1)], [MID, footOf(c.main2, c.trim2)]] as const) fill(g, box(x, FOOT - 8, MID, 8), gradient(g, 0, FOOT - 8, 0, FOOT, `${colour} 0%, ${inLight(colour, -0.5)} 100%`));
  within(g, all, () => shadow(g, plate(-8), clear(SHADE, 0.7), 12));
}

const plate = arched(MID - HALF, Y - 26, 2 * HALF, H + 26, { sag: 15, left: 32 });

function paintPlate(g: Pen, { c, band }: { c: Theme; band: boolean }): void {
  lacquer(g, plate, [MID - HALF, Y - 26, 2 * HALF, H + 26], c, band ? () => enamel(g, [MID - HALF, BAND, 2 * HALF, 60], c, 0.5) : undefined);
}

/** What hangs under the ribbon: lacquer with when and where, and under it, if it is known, the toss on enamel. */
function paintStep(g: Pen, { c, toss }: { c: Theme; toss: boolean }): void {
  const [left, right, top] = [392, 1528, FOOT - 14];
  if (toss) {
    const shape = new Path2D(`M${left + 30} ${top + 108}H${right - 30}L${right - 46} ${top + 172}H${left + 46}Z`);
    shadow(g, shape, clear(SHADE, 0.7), 12, 12);
    within(g, shape, () => enamel(g, [left, top + 108, right - left, 64], c, 0.5));
  }
  lacquer(g, arched(left, top, right - left, 118, { sag: 0, left: 28 }), [left, top, right - left, 118], c);
}

/** The captain, else the first of their side who has a photo; both sides or none. */
function facesOf(match: Match | null): [TeamPlayer, TeamPlayer] | null {
  const [one, two] = [match?.team1, match?.team2].map((team) => {
    const seen = (team?.team_players ?? []).filter((p) => p.user?.avatar_url && p.is_playing_xi !== false);
    return seen.find((p) => p.role_in_team === "captain") ?? seen[0];
  });
  return one && two ? [one, two] : null;
}

export function MatchIntro({ state, match, sponsor }: OverlayElementProps["matchIntro"]) {
  const c = useTheme();
  const moves = useMotion();
  const [one, two] = teamMarks(state);
  const { event, round, venue, day, time, toss } = useOccasion(state, match);
  const faces = facesOf(match);
  const place: Place = [0, 0, 1920, FOOT];
  const cells = [venue && <Venue key="venue" text={venue} />, time && <Lit key="time" className={o.time}>{time}</Lit>, day && <Name key="day" forms={day} max={32} min={22} className={o.cell} />].filter(Boolean);
  // What is not known leaves its room to the rest.
  const down = 46 - (toss ? 26 : 0) - (sponsor ? 32 : 0) + (event ? 0 : -60) + (cells.length ? 0 : 40);
  return (
    <div role="img" aria-label={`${one.name} v ${two.name}`} className={cn(s.look, o.opener, !moves && s.still)}>
      <Art at={[0, 0, 1920, 1080]} paint={paintGround} by={c} className={o.falls} />
      {event && (
        <div className={o.event}>
          <Trophy />
          <Name forms={event} max={60} min={30} className={o.title} />
        </div>
      )}
      <div style={{ transform: `translateY(${down}px)` }}>
        <span className={o.horizon}>
          <Art at={place} paint={paintDawn} by={{ c, place }} className={o.dawns} style={{ transformOrigin: `${MID}px ${Y + 42}px` }} />
        </span>
        {faces && <Face player={faces[0]} x={352} />}
        {faces && <Face player={faces[1]} x={1568 - 236} />}
        {(cells.length > 0 || toss) && (
          <div className={o.hangs}>
            <Art at={[340, FOOT - 60, 1240, 280]} paint={paintStep} by={{ c, toss: !!toss }} />
            <div className={o.cells} style={{ gridTemplateColumns: cells.length === 3 ? "1fr 284px 1fr" : `repeat(${cells.length}, 1fr)` }}>{cells}</div>
            {toss && <Name forms={[toss, toss.replace(one.name, one.code).replace(two.name, two.code)]} max={29} min={22} className={o.toss} />}
          </div>
        )}
        <span className={s.runsOut}>
          <Art at={[0, Y - 40, 1920, H + 110]} paint={paintRibbon} by={{ c }} />
        </span>
        <SideName side={one} other={two} sizes={[38, 88]} className={o.side} style={{ left: 382 }} />
        <SideName side={two} other={one} sizes={[38, 88]} className={cn(o.side, o.far)} style={{ left: 1920 - 382 - 316 }} />
        <div className={o.stands}>
          <Art at={[MID - HALF - 40, Y - 70, 2 * HALF + 80, H + 150]} paint={paintPlate} by={{ c, band: !!round }} />
          <span className={o.versus} style={{ height: round ? 140 : 190 }}>
            <Lit>v</Lit>
          </span>
          {round && <Name forms={round} max={33} min={22} className={o.round} />}
        </div>
        <Medallion x={ENDS[0]} y={MIDDLE} r={134} team={one} className={o.lands} />
        <Medallion x={ENDS[1]} y={MIDDLE} r={134} team={two} className={o.lands} />
        {sponsor && <SponsorMark sponsor={sponsor} least={22} className={o.sponsor} style={{ top: FOOT + (toss ? 178 : 122) - (cells.length ? 0 : 100) }} />}
      </div>
    </div>
  );
}

/** A side's name on two lines, its last word large, in the same letters as the other side's. `sizes`: of both lines at the most, px. */
export function SideName({ side, other, sizes: [first, last], className, style }: { side: TeamMark; other: TeamMark; sizes: readonly [number, number]; className?: string; style?: CSSProperties }) {
  const [lines, like] = [linesOf(side.name, 99), linesOf(other.name, 99)];
  return (
    <div className={cn(o.sideName, className)} style={style}>
      {lines && <Name forms={lines[0]} like={like?.[0].toUpperCase()} max={Math.round(first)} min={23} className={o.first} />}
      <Name forms={lines ? lines[1] : [side.name, side.code]} like={like?.[1]} max={Math.round(last)} min={24} className={o.last} />
    </div>
  );
}

/** "Victoria Park" over "Northfield". */
function Venue({ text }: { text: string }): ReactNode {
  const [ground, ...town] = text.split(", ");
  if (!town.length || text.length < 18) return <Name forms={text} max={32} min={22} className={o.cell} />;
  return (
    <span>
      <Name forms={ground!} max={28} min={22} className={o.cell} />
      <Name forms={town.join(", ")} max={24} min={22} className={o.town} />
    </span>
  );
}

function Face({ player, x }: { player: TeamPlayer; x: number }) {
  const photo = useWindow(player.user?.avatar_url);
  const { onLacquer } = useTheme();
  if (!photo) return null;
  return (
    <span className={o.faces}>
      <Window {...photo} x={x} y={Y - 288} width={236} height={296} />
      <Name forms={player.user?.full_name ?? ""} max={24} min={22} className={o.who} style={{ left: x + 22, color: onLacquer }} />
    </span>
  );
}

const TROPHY = "#fff3c4 0%, #f3c64f 34%, #c98b1c 62%, #fbe08a 78%, #a86d10 100%";

/** A cup for what is played for: a tournament has no mark of its own. */
function paintTrophy(g: Pen): void {
  const gold = gradient(g, -52, 0, 52, 0, TROPHY);
  const handles = new Path2D("M-34 -44H-54Q-58 -4 -26 6M34 -44H54Q58 -4 26 6");
  const cup = new Path2D("M-36 -54H36Q38 8 0 18Q-38 8 -36 -54Z");
  const foot = new Path2D("M-6 14H6L9 36H-9ZM-22 36H22L28 52H-28Z");
  g.lineCap = g.lineJoin = "round";
  for (const shape of [cup, foot]) shadow(g, shape, clear(SHADE, 0.6), 6, 5);
  line(g, handles, "#7a4a08", 12);
  line(g, handles, gold, 9);
  for (const shape of [foot, cup]) {
    fill(g, shape, gold);
    line(g, shape, "#fff6d6", 1.6, 0.75);
  }
  fill(g, new Path2D("M-28 -50Q-30 -8 -10 6Q-20 -14 -18 -50Z"), "#ffffff", 0.4);
  const ball = new Path2D();
  ball.arc(0, -22, 15, 0, 2 * Math.PI);
  fill(g, ball, radial(g, -4, -28, 24, "#ff7a6a 0%, #c81f2a 55%, #7d0f1c 100%"));
  g.setLineDash([2.6, 2]);
  line(g, new Path2D("M-5 -36Q3 -22 -5 -8M5 -36Q-3 -22 5 -8"), "#ffffff", 1.6);
  g.setLineDash([]);
}

const Trophy = () => <Art at={[MID - 80, 40, 160, 140]} paint={paintCup} by="cup" />;
const paintCup = (g: Pen) => {
  g.translate(MID, 108);
  paintTrophy(g);
};
