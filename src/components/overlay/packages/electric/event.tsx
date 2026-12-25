"use client";

/**
 * The moments. A six, a wicket and what somebody has reached fill the
 * picture for a few seconds: the side's enamel shoots in and climbs, and the
 * word lands on it. A four and a free hit come often, with the ball in play
 * behind them: they are a band over the bar.
 */

import type { CSSProperties, ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { TeamMark } from "../parts";
import { Fit, nameForms, teamForms } from "../shared/fit";
import { momentOf, type Moment } from "../shared/moment";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { el, paint, type Paint } from "./colour";
import { Crest } from "./crest";
import styles from "./electric.module.css";
import { Balls, climbed, Dash, Glint, Raised, Six, Splinters, Wicket } from "./event-art";
import { balanced, Letters, On } from "./letters";
import { Art, at, Band, Enamel, Flare, Glass, Glow, Lean, Lit, Shadow, Slashes, Slat } from "./material";
import { Frame, RIM } from "./photo";
import { CAP, Shout, sized, wordWidth } from "./shout";

/** The height at which an x counts. */
const MID = 560;
const x = (px: number, y: number) => at(px, y, MID);
/** And in the band. */
const STRIP_MID = 720;

/** What climbs: its children's own right is up along the slope. */
const Climb = ({ children }: { children: ReactNode }) => <div className={styles.climb}>{children}</div>;
/** A piece of it that comes on its own, `ms` after the first. */
const Comes = ({ how, ms = 0, children }: { how: "shoots" | "lands" | "wipes" | "rises"; ms?: number; children: ReactNode }) => (
  <div className={cn(styles.layer, styles[how])} style={{ animationDelay: `${ms}ms` }}>
    {children}
  </div>
);

export function Event(props: OverlayElementProps["sting"]) {
  const moment = momentOf(props);
  const face = useImageFallback(moment.person?.photo ?? null).show;
  const Picture = props.kind === "four" || props.kind === "free_hit" ? Strip : props.kind === "wicket" ? Out : Reached;
  return (
    <Letters className={styles.event} aria-label={moment.word}>
      <span className="sr-only">{moment.word} </span>
      <Picture moment={moment} kind={props.kind} layout={props.layout} face={face} />
    </Letters>
  );
}

interface PictureProps extends Pick<OverlayElementProps["sting"], "kind" | "layout"> {
  moment: Moment;
  /** There is a photo of whom it is about. */
  face: boolean;
}

/** The night over the whole ground. It ends where the bar is: that stays lit. */
function Night({ layout, side }: Pick<PictureProps, "layout"> & { side: Paint }) {
  const [from, to] = layout === "top" ? [200, 1300] : [-100, layout === "compact" ? 870 : 946];
  const veil = (y: number, colour: string, opacity: number): [number, string, number] => [y / 1080, colour, opacity];
  return (
    <div className={cn(styles.layer, styles.falls)}>
      <Art width={1920} height={1080}>
        <Band x1={0} x2={1920} y1={0} y2={1080} stops={[veil(Math.max(0, from - 90), el("n0"), from > 0 ? 0 : 0.8), veil(Math.max(0, from), el("n0"), 0.8), veil(from + 420, el("n1"), 0.74), veil(to - 150, el("n0"), 0.84), veil(to - 60, el("n0"), 0.42), veil(to, el("n0"), 0)]} />
        <Glow cx={1560} cy={from > 0 ? 660 : 330} rx={960} ry={from > 0 ? 480 : 560} stops={[[0, paint(side)("glow"), 0.34], [1, paint(side)("glow"), 0]]} />
        <Lean mid={540}>
          {([[120, 260, 0.13], [900, 130, 0.12], [1180, 420, 0.18], [1700, 60, 0.28], [1790, 8, 0.6], [330, 3, 0.45]] as const).map(([px, width, opacity]) => (
            <Band key={px} x1={px} x2={px + width} y1={Math.max(-10, from - 40)} y2={to - 60} stops={[[0, el("beam"), from > 0 ? 0 : opacity], [0.14, el("beam"), opacity], [1, el("beam"), 0]]} />
          ))}
        </Lean>
      </Art>
    </div>
  );
}

/** Below a bar that is on top the picture moves down, and beside the corner it is smaller. */
const PLACE: Record<PictureProps["layout"], CSSProperties | undefined> = {
  bottom: undefined,
  top: { transform: "translateY(96px)" },
  compact: { transform: "scale(0.9)", transformOrigin: "1920px 0" },
};

/** A title in one row or, where one would be small, in two; and how large its letters are. */
function rowsOf(text: string, width: number, height: number): { rows: string[]; size: number } {
  const words = text.toUpperCase().split(/\s+/);
  const wide = words.map((word) => wordWidth(word, 92));
  const inOne = (wide.reduce((a, b) => a + b, 0) * height * 0.62) / width;
  const { rows: counts } = balanced(wide, 0.18, inOne > 1 && words.length > 1 ? 2 : 1);
  let from = 0;
  const rows = counts.map((n) => words.slice(from, (from += n)).join(" "));
  const row = rows.length > 1 ? height * 0.46 : height;
  return { rows, size: Math.min(...rows.map((r) => sized(r, width, row / CAP).size)) };
}

/** The word around the height `middle`, with its left foot on the lean through `left`. */
function Word({ text, left, middle, width, height, side, face, glint }: { text: string; left: number; middle: number; width: number; height: number; side: Paint; face?: "volt" | "ice"; /** How far the light on its last corner reaches. */ glint?: number }) {
  const { rows, size } = rowsOf(text, width, height);
  const step = size * (CAP + 0.13);
  const foot = middle + (size * CAP - step * (rows.length - 1)) / 2;
  const start = (y: number) => at(left, y, middle + height / 2);
  const cuts = rows.map((r) => sized(r, width, size).stretch);
  return (
    <Art width={1920} height={1080}>
      {rows.map((r, i) => (
        <Shout key={r + i} word={r} x={start(foot + i * step)} y={foot + i * step} size={size} stretch={cuts[i]} side={side} face={face} />
      ))}
      {glint && <Glint x={start(foot - size * CAP) + wordWidth(rows[0]!, cuts[0]!) * size - size * 0.05} y={foot - size * CAP - 4} r={glint} />}
    </Art>
  );
}

/** Whose moment it is and what they made of it, on a plate with a leaning end; and under it one line more. */
function Plate({ moment, box: [x1, x2, y1, y2], side, live, children }: { moment: Moment; box: readonly [x1: number, x2: number, y1: number, y2: number]; side: Paint; live: boolean; children?: string | null }) {
  const { person, figure } = moment;
  const h = y2 - y1;
  const line = y1 + h * 0.71;
  const ink = live ? el("tile-ink") : el("ink");
  const team = moment.side && teamForms(moment.side.name, moment.side.code);
  return (
    <>
      <Comes how="wipes" ms={400}>
        <Art width={1920} height={1080}>
          <Lean mid={MID}>
            <Shadow x1={x1 - 4} x2={x2 + 22} y1={y1 + 14} y2={y2 + 14} blur={9} opacity={0.6} />
            <Slat x={x2 + 4} width={9} side={side} y1={y1} y2={y2} />
            <Slat x={x2 + 17} width={5} side={side} kind="edge" y1={y1} y2={y2} />
            {live ? <Lit x1={x1} x2={x2} y1={y1} y2={y2} reach={90} /> : <Glass x1={x1} x2={x2} y1={y1} y2={y2} />}
          </Lean>
          <Flare x={x(x1 + 300, y1)} y={y1} r={120} strong={live ? 1 : 0.6} />
        </Art>
        <On x={x(x1 + 30, y1 + h / 2)} y={line} width={x2 - x1 - 60} style={{ color: ink }}>
          <Fit forms={person ? nameForms(person.name) : (team ?? "")} max={h * 0.55} min={26} className={person ? styles.name : styles.head} style={{ flex: "1 1 0" }} />{" "}
          {figure && (
            <>
              <b className={styles.num} style={{ fontSize: h * 0.74, marginLeft: 26 }}>
                {figure.value}
              </b>{" "}
              {figure.note && (
                <span className={styles.lab} style={{ fontSize: h * 0.345, marginLeft: 12, color: live ? el("tile-quiet") : el("soft") }}>
                  {/ball/.test(figure.note) ? "off " : ""}
                  {figure.note}
                </span>
              )}{" "}
            </>
          )}
        </On>
      </Comes>
      {children && (
        <Comes how="wipes" ms={520}>
          <span className={styles.tag} style={{ left: x(x1 + 26, y2 + 31), top: y2 + 5, color: paint(side)("on"), "--a": paint(side)("top"), "--b": paint(side)("main"), "--c": paint(side)("foot"), "--edge": paint(side)("edge-b") } as CSSProperties}>
            <span className={cn(styles.lab, moment.line.includes(children) && kindOfLine(moment))} style={{ fontSize: Math.max(22, Math.min(31, 1500 / children.length)) }}>
              {children}
            </span>
          </span>{" "}
        </Comes>
      )}
    </>
  );
}

/** "c Tom Ashby b Faisal Khan" is not set in capitals. */
const kindOfLine = (moment: Moment) => (moment.person ? styles.plain : undefined);

/** "6 fours  2 sixes" */
const counted = ({ facts }: Moment) => facts.map((f) => `${f.value} ${f.label}`).join(", ") || null;

/** The words under the plate: how they are out, a sentence of the producer's, or how many fours and sixes. A long one has a shorter form. */
const underneath = (moment: Moment) => moment.line.find((line) => line.length <= 46) ?? moment.line.at(-1) ?? counted(moment);

/** Whose picture it is: the player in a frame, or where nobody has taken a photo the crest alone in the lamps, larger than any. */
function Hero({ moment, crest, face, side, box: [x1, x2, y1, y2], mid = MID, out = false }: { moment: Moment; crest: TeamMark | null; face: boolean; side: Paint; box: readonly [x1: number, x2: number, y1: number, y2: number]; mid?: number; out?: boolean }) {
  const [cx, cy] = climbed([(x1 + x2) / 2, (y1 + y2) / 2]);
  const size = (y2 - y1) * 0.94;
  if (face) {
    return (
      <Comes how="rises" ms={220}>
        <Climb>
          <Art width={1920} height={1080}>
            <Lean mid={mid}>
              <Shadow x1={x1 + 12} x2={x2 + 18} y1={y1 + 24} y2={y2 + 8} blur={18} opacity={0.55} />
            </Lean>
          </Art>
        </Climb>
        <Frame person={{ photo: moment.person!.photo, side: side === "out" ? null : side }} x1={x1} x2={x2} y1={y1} y2={y2} rise={0} mid={mid} bend={climbed} closed off={out} rim={out ? "#e8e9ff" : RIM.live} scale={y2 - y1 > 400 ? 2.1 : 1.4} />
      </Comes>
    );
  }
  if (!crest) return null;
  return (
    <Comes how="rises" ms={220}>
      <Art width={1920} height={1080}>
        <Glow cx={cx} cy={cy} rx={size * 0.86} ry={size * 0.86} stops={[[0, "#fff", 0.6], [0.32, paint(side)("hot"), 0.42], [1, paint(side)("hot"), 0]]} />
      </Art>
      <Crest team={crest} size={size} style={{ position: "absolute", left: cx - size * 0.4675, top: cy - size / 2 }} />
    </Comes>
  );
}

/** A six, a fifty, a hundred, wickets, a title of the producer's: the word on the side's enamel, the player to its right in the light. */
function Reached({ moment, kind, layout, face }: PictureProps) {
  const side = moment.side?.no ?? null;
  const c = paint(side);
  const balls = kind === "three_for" || kind === "hat_trick" ? 3 : kind === "five_for" ? 5 : 0;
  const alone = !moment.side && !face;
  return (
    <>
      <Night layout={layout} side={side} />
      <div className={styles.layer} style={PLACE[layout]}>
        <Climb>
          <Comes how="shoots">
            <Art width={1920} height={1080}>
              <Lean mid={MID}>
                <Shadow x1={-300} x2={2200} y1={340} y2={826} blur={24} opacity={0.6} />
                <Glass x1={-300} x2={430} y1={372} y2={800} span={[-100, 1900]} opacity={0.96} />
                <Glass x1={424} x2={1330} y1={338} y2={776} span={[-100, 1900]} opacity={0.96} />
                <Glass x1={1324} x2={2300} y1={300} y2={752} span={[-100, 1900]} opacity={0.96} />
                <Slashes x1={1324} x2={2300} y1={300} y2={752} from={1700} colour={el("slash")} opacity={0.5} count={8} scale={2.2} />
              </Lean>
              <Dash x1={-200} x2={520} y={388} h={4} colour={el("volt")} opacity={0.9} />
              <Dash x1={-300} x2={330} y={356} h={2.5} colour="#fff" opacity={0.7} />
              <Dash x1={300} x2={1180} y={725} h={5} colour={el("volt")} opacity={0.9} />
              <Dash x1={-300} x2={260} y={752} h={3} colour={c("line")} opacity={0.9} />
              <Dash x1={700} x2={1500} y={318} h={3} colour="#fff" opacity={0.6} />
              <Dash x1={900} x2={1380} y={300} h={5} colour={el("volt")} opacity={0.8} />
            </Art>
          </Comes>
          <Comes how="shoots" ms={60}>
            <Art width={1920} height={1080}>
              <Lean mid={MID}>
                <Shadow x1={-300} x2={1262} y1={420} y2={724} blur={14} opacity={0.6} />
                <Enamel side={side} x1={-300} x2={1250} y1={404} y2={712} lamp={560} bend={0.7} streaks={[[-40, 150, 0.16], [130, 22, 0.16], [1010, 90, 0.14]]} />
                <Slat x={1254} width={20} side={side} kind="edge" y1={404} y2={712} />
                <Slat x={1280} width={9} side={side} y1={404} y2={712} />
                <Slat x={1295} width={4} side={side} kind="edge" y1={404} y2={712} />
              </Lean>
            </Art>
          </Comes>
        </Climb>
        {kind === "six" && <Six side={side} />}
        {(kind === "fifty" || kind === "hundred") && <Raised side={side} />}
        {!!balls && <Balls count={balls} />}
        <Hero moment={moment} crest={moment.side} face={face} side={side} box={[1340, 1758, 196, 800]} />
        <Climb>
          <Comes how="lands" ms={120}>
            <Word text={moment.word} left={196} middle={557} width={alone ? 1500 : 1080} height={412} side={side} glint={118} />
            <Art width={1920} height={1080}>
              <Splinters list={[[1330, 330, 34, 14, el("volt")], [1352, 372, 16, 8, "#fff"], [1160, 300, 12, 6, c("line")], [1300, 262, 10, 22, c("line")], [142, 420, 26, 10, "#fff"], [96, 470, 12, 24, el("volt")], [180, 380, 9, 9, c("line")], [70, 700, 26, 9, c("line")], [1836, 330, 14, 26, el("volt")], [1800, 690, 24, 9, "#fff"], [1884, 420, 10, 10, c("line")]]} />
            </Art>
          </Comes>
          <Plate moment={moment} box={[1262, 1842, 782, 866]} side={side} live>
            {underneath(moment)}
          </Plate>
        </Climb>
      </div>
    </>
  );
}

/** A wicket: the bowling side's enamel comes in, the stumps fly, and the light on the batter is off. */
function Out({ moment, layout, face }: PictureProps) {
  const side = moment.side?.no ?? null;
  const c = paint(side);
  return (
    <>
      <Night layout={layout} side={side} />
      <div className={styles.layer} style={PLACE[layout]}>
        <Climb>
          <Comes how="shoots">
            <Art width={1920} height={1080}>
              <Lean mid={MID}>
                <Shadow x1={-300} x2={2200} y1={340} y2={796} blur={24} opacity={0.6} />
                <Glass x1={-300} x2={620} y1={352} y2={770} span={[-100, 1900]} opacity={0.96} />
                <Glass x1={614} x2={2300} y1={322} y2={740} span={[-100, 1900]} opacity={0.96} />
              </Lean>
              <Dash x1={-200} x2={220} y={336} h={3} colour="#fff" opacity={0.5} />
              <Dash x1={980} x2={1720} y={306} h={3} colour={c("body-a")} opacity={0.8} />
            </Art>
          </Comes>
        </Climb>
        <Wicket />
        <Climb>
          <Comes how="shoots" ms={60}>
            <Art width={1920} height={1080}>
              <Lean mid={MID}>
                <Shadow x1={560} x2={2300} y1={420} y2={700} blur={14} opacity={0.6} />
                <Enamel side={side} x1={566} x2={2300} y1={398} y2={690} lamp={1150} bend={0.7} streaks={[[760, 150, 0.15], [930, 22, 0.16], [1580, 90, 0.14]]} />
                <Slat x={545} width={16} side={side} kind="edge" y1={398} y2={690} />
                <Slat x={530} width={8} side={side} y1={398} y2={690} />
              </Lean>
              <Dash x1={560} x2={1400} y={378} h={4} colour="#fff" opacity={0.7} />
              <Dash x1={700} x2={1840} y={705} h={4} colour={c("body-a")} opacity={0.9} />
            </Art>
          </Comes>
        </Climb>
        <Hero moment={moment} crest={moment.side} face={face} side={side} box={[132, 548, 190, 792]} out />
        <Climb>
          <Comes how="lands" ms={120}>
            <Word text={moment.word} left={604} middle={548} width={1190} height={262} side={side} face="ice" glint={96} />
            <Art width={1920} height={1080}>
              <Splinters list={[[1850, 330, 14, 26, "#fff"], [1880, 470, 24, 9, "#ff5a48"], [1810, 734, 26, 10, "#fff"], [90, 420, 12, 24, c("line")], [64, 640, 24, 9, "#fff"]]} />
            </Art>
          </Comes>
          <Plate moment={moment} box={[590, 1420, 734, 816]} side={side} live={false}>
            {underneath(moment)}
          </Plate>
        </Climb>
      </div>
    </>
  );
}

/** A four, a free hit: the same letters in a band over the bar. The upper half of the picture stays free. */
function Strip({ moment, kind, layout, face }: PictureProps) {
  const side = moment.side?.no ?? null;
  const c = paint(side);
  const four = kind === "four";
  const compact = layout === "compact";
  const start = compact ? 70 : -300;
  // Where the word's enamel ends, the plate begins, and all of it ends.
  const [end, plate, last] = four ? [900, 1066, 1640] : [1010, 1176, 1770];
  const [y1, mid, y2] = [650, 732, 808];
  // Beside the corner it is smaller, and under a bar on top it goes to the picture's foot.
  const k = compact ? 1160 / (last - 40) : 1;
  const place = compact ? `translate(${690 - 70 * k}px, ${1036 - 922 * k}px) scale(${k})` : layout === "top" ? "translateY(96px)" : undefined;
  return (
    <div className={styles.layer} style={{ transform: place, transformOrigin: "0 0" }}>
      <Climb>
        <Comes how="shoots">
          <Art width={1920} height={1080}>
            <Lean mid={STRIP_MID}>
              <Shadow x1={start} x2={last + 20} y1={y1} y2={y2 + 14} blur={12} opacity={0.55} />
              <Glass x1={start} x2={last} y1={y1} y2={y2} span={[end - 300, last]} opacity={0.98} />
              <Slat x={last + 4} width={10} side={side} y1={y1} y2={y2} />
              <Slat x={last + 18} width={5} side={side} kind="edge" y1={y1} y2={y2} />
              <Lit x1={end} x2={last} y1={y1} y2={mid} reach={90} />
              <Enamel side={side} x1={start} x2={end} y1={y1 - 8} y2={y2 - 8} lamp={420} bend={0.7} streaks={[[-60, 90, 0.16], [60, 14, 0.16], [end - 110, 50, 0.14]]} />
              <Slat x={end + 3} width={11} side={side} kind="edge" y1={y1 - 8} y2={y2 - 8} />
            </Lean>
            <Flare x={at(plate + 280, y1, STRIP_MID)} y={y1} r={120} />
            <Dash x1={start + 40} x2={start + 700} y={y1 - 20} h={3.5} colour={el("volt")} opacity={0.9} />
            <Dash x1={start + 500} x2={last - 200} y={y2 + 10} h={4} colour={c("line")} opacity={0.9} />
          </Art>
        </Comes>
        <Comes how="lands" ms={90}>
          <Word text={moment.word} left={four ? 118 : 104} middle={724} width={end - 170} height={four ? 172 : 140} side={side} />
        </Comes>
        <Comes how="wipes" ms={300}>
          <StripWords moment={moment} x1={plate} x2={last} mid={mid} y2={y2} />
        </Comes>
      </Climb>
      <Hero moment={moment} crest={moment.side} face={face} side={side} box={[end - 6, plate + 4, 596, 820]} mid={STRIP_MID} />
    </div>
  );
}

/** Who hit it, lit, and what they have made; of a free hit first what counts. */
function StripWords({ moment, x1, x2, mid, y2 }: { moment: Moment; x1: number; x2: number; mid: number; y2: number }) {
  const { side: team, person, figure, line } = moment;
  const name = person ? nameForms(person.name) : team ? teamForms(team.name, team.code) : [];
  const said = person && line.length ? line : null;
  const lx = (y: number) => at(x1 + 34, y, STRIP_MID);
  return (
    <>
      <On x={lx(mid - 40)} y={mid - 24} width={x2 - x1 - 70} style={{ color: el("tile-ink") }}>
        <Fit forms={said ?? name} max={46} min={26} className={person ? styles.name : styles.head} style={{ flex: "1 1 0" }} />
      </On>{" "}
      <On x={lx(y2 - 38)} y={y2 - 20} width={x2 - x1 - 66}>
        {said ? <Fit forms={name} max={36} min={24} className={styles.name} style={{ flex: "1 1 0" }} /> : figure || !line.length ? null : <Fit forms={line} max={32} min={24} className={styles.lab} style={{ flex: "1 1 0" }} />}{" "}
        {figure && (
          <>
            <b className={styles.num} style={{ fontSize: 52, color: el("volt-ink"), marginLeft: said ? 24 : 0 }}>
              {figure.value}
            </b>{" "}
            <span className={styles.lab} style={{ fontSize: 28, marginLeft: 12, color: el("soft") }}>
              off {figure.note}
            </span>{" "}
          </>
        )}
        {!said && (
          <span className={styles.name} style={{ fontSize: 30, marginLeft: "auto" }}>
            {counted(moment)}
          </span>
        )}
      </On>
    </>
  );
}
