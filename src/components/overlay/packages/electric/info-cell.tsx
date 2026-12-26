"use client";

/** The one thing at a time that the bar says beside the score: what is needed, then in turns the rates, the stand, the last wicket, words. */

import { useContext, useEffect, useState, type ReactNode } from "react";
import { useBefore, type BarLine } from "../shared/bar";
import { Fit } from "../shared/fit";
import { INFO_TURN_MS, InfoTurnContext, type InfoFact } from "../shared/info";
import { FIGURES, MID, x } from "./bar-parts";
import { el } from "./colour";
import styles from "./electric.module.css";
import { Figures, On, Rows, Words } from "./letters";
import { Art, Enamel, Flare, Lean } from "./material";

/** For a moment after a count has gone up: runs, wickets. */
export function useJust(count: number, ms: number): boolean {
  const [seen, see] = useState({ count, times: 0, up: false });
  if (seen.count !== count) see({ count, times: seen.times + 1, up: count > seen.count });
  const [over, setOver] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setOver(seen.times), ms);
    return () => clearTimeout(timer);
  }, [seen.times, ms]);
  return seen.up && seen.times > over;
}

/** What has room at once: two short facts under each other, or one, or a sentence. */
type Page = { id: string; strong: boolean; facts: readonly InfoFact[]; words: readonly string[] | null };
const short = ({ label = "", value }: InfoFact) => !!label && label.length < 10 && value.length < 6;

/** `told`: what stands elsewhere in the bar already. */
function pagesOf(line: BarLine, told?: string): Page[] {
  const page = (facts: readonly InfoFact[], words: readonly string[] | null, i = 0): Page => ({ id: `${line.id}-${i}`, strong: line.strong, facts, words });
  if (line.text) return [page([], line.text)];
  const pages: InfoFact[][] = [];
  for (const fact of line.facts) {
    const last = pages.at(-1);
    if (told && fact.label === told) continue;
    if (last?.length === 1 && short(last[0]!) && short(fact)) last.push(fact);
    else pages.push([fact]);
  }
  return pages.map((facts, i) => (facts[0]!.label ? page(facts, null, i) : page([], [facts[0]!.value], i)));
}

/** The page that is on now: those of one turn share its time. */
export function usePage(line: BarLine | null, told?: string): Page | null {
  const pages = line ? pagesOf(line, told) : [];
  const held = useContext(InfoTurnContext);
  const [at, setAt] = useState(0);
  const many = held === null ? pages.length : 1;
  const turn = pages[0]?.id;
  useEffect(() => {
    if (many < 2) return;
    const timer = setInterval(() => setAt((n) => n + 1), INFO_TURN_MS / many);
    return () => {
      clearInterval(timer);
      setAt(0);
    };
  }, [many, turn]);
  return pages[at % pages.length] ?? null;
}

export interface InfoProps {
  line: BarLine | null;
  /** Px of glass, from its upper left corner on. */
  width: number;
  /** What it says when there is nothing else. */
  quiet: string;
  told?: string;
  /** Somebody is out. */
  out: boolean;
}

export function Info({ line, width, quiet, told, out }: InfoProps) {
  const page = usePage(line, told) ?? { id: "quiet", strong: false, facts: [], words: [quiet] };
  const before = useBefore(page);
  return (
    <>
      {before && !out && <Said key={before.id} page={before} width={width} gone />}
      {out ? <Out width={width} /> : <Said key={page.id} page={page} width={width} />}
    </>
  );
}

/** Two rows on one left edge that leans with the cell. */
const Two = ({ first, second, width }: { first: ReactNode; second: ReactNode; width?: number }) => (
  <>
    <On x={x(18, 30)} y={45} width={width}>
      {first}
    </On>{" "}
    <On x={x(18, 67)} y={77} width={width}>
      {second}
    </On>
  </>
);

const Label = ({ size, children }: { size: number; children: ReactNode }) => (
  <span className={styles.lab} style={{ fontSize: size, color: el("soft") }}>
    {children}
  </span>
);

const Figure = ({ size, children }: { size: number; children: string }) => (
  <span className={styles.num} style={{ fontSize: size, marginLeft: 6 }}>
    <Figures>{children}</Figures>
  </span>
);

/** One of two facts: its figure is as large as the label leaves it room ("Run rate 13.09" beside a photo). */
const Short = ({ fact, max }: { fact: InfoFact; max: number }) => (
  <>
    <Label size={20}>{fact.label}</Label>{" "}
    <Fit forms={fact.value} max={max} min={18} className={styles.num} style={{ flex: "1 1 0", marginLeft: 6 }}>
      {() => <Figures>{fact.value}</Figures>}
    </Fit>
  </>
);

function Said({ page, width, gone = false }: { page: Page; width: number; gone?: boolean }) {
  return (
    <div className={styles.said} data-gone={gone || undefined} aria-hidden={gone || undefined} style={{ width, color: el(page.strong ? "volt-ink" : "ink") }}>
      <What page={page} width={width} />
    </div>
  );
}

function What({ page, width }: { page: Page; width: number }) {
  const [one, two] = page.facts;
  // "Need 19 from 8 balls": what is needed large, the rest under it.
  const need = page.strong && /^(\D+)(\d+) (.+)$/.exec(page.words?.[0] ?? "");
  if (need) {
    return (
      <Two
        first={
          <>
            <Label size={25}>{need[1]}</Label> <Figure size={45}>{need[2]!}</Figure>
          </>
        }
        second={
          <Fit forms={need[3]!} max={24} min={19} className={styles.lab} style={{ width: width - 28, color: el("soft") }}>
            {() => <Words text={need[3]!} />}
          </Fit>
        }
      />
    );
  }
  if (page.words) return <Block forms={page.words} width={width} className={page.strong ? styles.head : styles.name} max={34} top={5} />;
  if (one && two) return <Two width={width - 28} first={<Short fact={one} max={36} />} second={<Short fact={two} max={27} />} />;
  return (
    <>
      <On x={x(18, 24)} y={31}>
        <Label size={21}>{one!.label}</Label>
      </On>{" "}
      {/[a-z]{2}/i.test(one!.value) ? (
        <Block forms={[one!.value]} width={width} className={styles.name} max={40} top={37} most={2} />
      ) : (
        <On x={x(18, 62)} y={FIGURES}>
          <Fit forms={one!.value} max={44} min={24} className={styles.num} style={{ width: width - 32 }} />
        </On>
      )}
    </>
  );
}

/** Words on the same left edge, down to the foot of the glass. */
const Block = ({ forms, width, className, max, top, most = 4 }: { forms: readonly string[]; width: number; className?: string; max: number; top: number; most?: number }) => (
  <span className={styles.layer} style={{ left: 18, top }}>
    <Rows left forms={forms} width={width - 34} height={90 - top} max={max} min={19} most={most} mid={MID - top} className={className} />
  </span>
);

/** Somebody is out: red over the glass, for a moment. */
const Out = ({ width }: { width: number }) => (
  <div className={styles.out} style={{ width }}>
    <Art width={width} height={92}>
      <Lean mid={0}>
        <Enamel side="out" x1={-6} x2={width} y1={5} y2={92} lamp={width * 0.6} safe={9} streaks={[[width * 0.7, 26, 0.16], [width * 0.86, 6, 0.16]]} />
      </Lean>
      <Flare x={width * 0.6} y={5.6} r={70} strong={0.9} />
    </Art>
    <On x={x(width / 2, 48)} y={63} from="center">
      <span className={styles.num} style={{ fontSize: 40, fontWeight: 900, fontStretch: "88%" }}>
        Wicket
      </span>
    </On>
  </div>
);
