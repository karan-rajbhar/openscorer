"use client";

/** A card over the whole picture: the night with the rose in bloom at two of its corners, a head of lacquer, the pearl sheet and its foot. */
import { createContext, useMemo, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { CARD_BODY, type CardProps, type FactItem, type StarMark } from "../../parts";
import { alike, contrast } from "../../shared";
import { Medallion } from "../emblems";
import { Digits, Lit } from "../letters";
import { useMotion } from "../live";
import { Art, clear, type Pen } from "../paint";
import { drawRose, foldInk, smooth } from "../rose";
import s from "../stage.module.css";
import { inLight, useTheme, type Theme } from "../theme";
import { Facts } from "./facts";
import { paintBloom, paintHead, paintPlate, paintSheet, Under } from "./ground";
import { Grown, halved, Title } from "./letters";
import { Cup, Face, Seal, Sponsor } from "./marks";
import p from "./parts.module.css";

type CardSize = NonNullable<CardProps["size"]>;

/** Of the card a part lies on: two tables beside each other keep to their halves. */
export const OnCard = createContext<CardSize>("mid");

/** The body and 78 px on both sides, so that a table's lines run from edge to edge. */
const WIDTH: Record<CardSize, number> = { wide: CARD_BODY.wide + 84, mid: CARD_BODY.mid + 156, slim: CARD_BODY.slim + 80 };
const FOOT = 100;

/** The rose over the whole night, hardly to be seen, and gone before it ends. */
function paintNight(g: Pen, { c }: { c: Theme }): void {
  const ink = foldInk(c.fold1, c.fold2);
  drawRose(g, { x: 960, y: 470, petals: 40, radius: 1500, box: [0, 0, 1920, 1080], paint: ({ far }) => ({ ink, alpha: 0.075 * (1 - smooth(480, 940, far)) }) });
}

/** The picture behind, dark. It reaches beyond the picture: a preview may show the card smaller. */
export function Night() {
  const c = useTheme();
  const ground = `radial-gradient(circle 1536px at 50% 44%, ${clear(c.night1, 0.8)} 0%, ${clear(c.night2, 0.9)} 55%, ${clear(c.night3, 0.98)} 100%)`;
  return (
    <div className={p.night}>
      <span style={{ background: ground }} />
      <Art at={[0, 0, 1920, 1080]} paint={paintNight} by={{ c }} />
    </div>
  );
}

/** At two corners of what it lies behind, `width` px wide. Behind something small they are smaller, or one would lie on the other. */
export function Blooms({ width, size = 1 }: { width: number; size?: number }) {
  const { lit, shade } = useTheme();
  const by = { radius: 1000 * size, petals: 34, fly: 60 * size, lit, shade };
  const half = 770 * size;
  const at = [-half, -half, 2 * half, 2 * half] as const;
  return (
    <>
      <span className={p.bloom} style={{ left: width - 36, top: 84 }}>
        <Art at={at} paint={paintBloom} by={{ ...by, loose: 390 * size, to: 690 * size }} />
      </span>
      <span className={p.bloom} style={{ left: 34, bottom: 70 }}>
        <Art at={at} paint={paintBloom} by={{ ...by, loose: 380 * size, to: 660 * size }} />
      </span>
    </>
  );
}

const PEARL = "#e6ebf4";

/** Both sides' colours as a line on pearl: dark enough to be read, and not to be taken for each other. */
function inksOf(c: Theme): CSSProperties {
  const dark = (hex: string) => {
    for (let v = 0; v > -1; v -= 0.06) {
      const at = inLight(hex, v);
      if (contrast(at, PEARL) >= 4.5) return at;
    }
    return c.ink;
  };
  // A pale side goes by its second colour: darkened, white is only grey.
  const wishes = (main: string, trim: string) => (contrast(main, "#ffffff") < 1.35 ? [trim, main] : [main, trim]).map(dark);
  const [one] = wishes(c.main1, c.trim1);
  const two = [...wishes(c.main2, c.trim2), dark(c.vivid2), dark(c.lacquer1)].find((ink) => !alike(ink, one!))!;
  return { "--ws-chart1": one, "--ws-chart2": two } as CSSProperties;
}

/** "Metro T20 League · Final": the league, and under it the round. */
function Event({ text }: { text: string }) {
  const [league = "", ...round] = text.split(" · ");
  const lines = (league.length > 30 && halved(league)) || [league];
  return (
    <span className={p.event}>
      {lines.map((line, i) => (
        <Grown key={i} forms={line} max={24} min={22} className={p.league} />
      ))}
      {round.length > 0 && <Grown forms={round.join(" · ")} max={23} min={22} className={p.round} />}
    </span>
  );
}

const Star = ({ person, label, value, note }: StarMark) => (
  <span className={p.star}>
    <Face person={person} r={56} className={p.starFace} />
    <span className={p.starWho}>
      <span className={p.footLabel}>{label}</span>
      <Grown forms={person.name} max={34} min={24} className={p.starName} />
    </span>
    <span className={p.starValue}>
      <Digits>{value}</Digits>
      {note && <small>{note}</small>}
    </span>
  </span>
);

/** The number a card is about, the largest on it. In the head it comes first, in the foot last. */
function Figure({ figure: { value, note, label }, large = false }: { figure: NonNullable<CardProps["figure"]>; large?: boolean }) {
  return (
    <span className={cn(p.total, large && p.large)}>
      {large && <Lit className={p.totalValue}>{value}</Lit>}
      {(label || note) && (
        <span className={p.totalOf}>
          {label && <b>{label}</b>}
          {note}
        </span>
      )}
      {!large && <Lit className={p.totalValue}>{value}</Lit>}
    </span>
  );
}

const End = ({ forms }: { forms: NonNullable<NonNullable<CardProps["foot"]>["end"]> }) => {
  const c = useTheme();
  return (
    <span className={p.end}>
      <Under paint={paintPlate} by={{ c }} out={20} />
      <Grown forms={forms} max={26} min={22} counts />
    </span>
  );
};

export function Card({ label, eyebrow, title, sub, crest, figure, size = "mid", stars, foot, sponsor, children }: CardProps) {
  const c = useTheme();
  const moves = useMotion();
  const inks = useMemo(() => inksOf(c), [c]);
  const slim = size === "slim";
  const width = WIDTH[size];
  // The two at the crease have their faces in the table. Who has an award stands in the foot.
  const star = stars?.find((one) => one.label);
  const facts: readonly FactItem[] = foot?.facts ?? [];
  const footed = facts.length > 0 || !!foot?.end || !!star;
  const inFoot = footed && !slim ? figure : null;
  const inHead = inFoot ? null : figure;
  const emblem = !!crest || !slim;
  const aside = !slim && (!!eyebrow || !!sponsor);
  const room = width - (emblem ? 230 : 40) - (aside ? 470 : 20) - (inHead ? 260 : 0);
  return (
    <div className={cn(s.look, p.scene, !moves && s.still)}>
      <Night />
      <section aria-label={label} className={p.card} data-size={size} style={{ width, ...inks }}>
        <Blooms width={width} size={slim ? 0.68 : 1} />
        <Under className={p.sheet} paint={paintSheet} by={{ foot: footed ? FOOT : 10, c }} out={60} />
        <header className={cn(p.head, emblem && p.withEmblem)}>
          <Under className={p.headPlate} paint={paintHead} by={{ c }} out={40} />
          {crest ? <Medallion x={116} y={75} r={80} team={crest} className={p.pops} /> : emblem && <Seal x={116} y={75} r={80} className={p.pops} />}
          <span className={p.titles}>
            {slim && eyebrow && <Grown forms={eyebrow} max={23} min={22} className={p.over} />}
            <Title forms={title} max={slim ? 46 : 60} min={34} room={room} />
            {sub && <Grown forms={sub} max={slim ? 25 : 27} min={22} className={p.sub} />}
          </span>
          {inHead && <Figure figure={inHead} large />}
          {aside && (
            <span className={p.aside}>
              {eyebrow && <Event text={eyebrow} />}
              {sponsor ? <Sponsor sponsor={sponsor} width={196} height={92} /> : crest && eyebrow && <Cup size={92} />}
            </span>
          )}
        </header>
        <div className={cn(p.body, !footed && p.bodyAlone)}>
          <OnCard.Provider value={size}>{children}</OnCard.Provider>
        </div>
        {footed && (
          <footer className={p.foot} style={{ height: FOOT }}>
            <span className={p.footFacts}>
              {star && <Star {...star} />}
              {facts.length > 0 && <Facts items={facts} />}
            </span>
            {foot?.end && <End forms={foot.end} />}
            <span className={p.footEnd}>{inFoot && <Figure figure={inFoot} />}</span>
          </footer>
        )}
      </section>
    </div>
  );
}
