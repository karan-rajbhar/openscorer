"use client";

/**
 * One person, large. Their photo stands in the cut or, as most have none,
 * their side's crest on its enamel. Beside it on the glass are their name and
 * the number it is about, and on the dark line at the foot what goes with it.
 */

import { cn } from "~/lib/utils";
import type { FactItem, LookParts } from "../../parts";
import { initialsOf } from "../../shared/derive";
import { useImageFallback } from "../../shared/use-image-fallback";
import { Crest } from "../crest";
import { Art, lean } from "../draw";
import { pane, Photo } from "../event-art";
import { At, Name, Squeeze } from "../letters";
import { Root } from "../root";
import css from "./faces.module.css";
import { apart, Figure, Ticked } from "./figure";
import card from "./parts.module.css";
import { Sponsor } from "./sponsor";

/** Where each cut is half way down the photo: its frame ... */
const FRAME = { x0: 226, x1: 640 };
/** ... and the end of the side's colour beside it. */
const FIELD = 690;
/** Here the words begin. */
const WORDS = 830;

export const Hero: LookParts["Hero"] = ({ label, person, side, crest, eyebrow, title, sub, figure, facts, foot, sponsor }) => {
  const photo = useImageFallback(person.photo);
  const all = [...facts, ...(foot?.facts ?? [])];
  // As high as what there is to say; the photo stands out over it.
  const said = 178 + (figure ? 190 : 0);
  const height = said + (all.length ? 150 : 0);
  const tall = Math.max(height + 130, 480);
  // The sponsor's plate hangs under it.
  const mid = sponsor ? 508 : 540;
  const on = (x: number, y: number) => lean(x, y, mid);
  const y1 = mid + tall / 2;
  const y0 = y1 - height;
  const m = (y0 + y1) / 2;
  const end = photo.show ? 1716 : 1640;
  const mark = crest ?? { no: null, name: person.name, code: initialsOf(person.name), logo: null };
  const size = photo.show ? Math.min(370, said + 60) : 440;
  const room = (y: number) => (photo.show ? on(end, y) - 200 : on(end, y) - 60) - WORDS;
  return (
    <Root label={label}>
      <div className={card.veil} />
      <Art box={[430, y0 - 40, 1490, height + 100]}>
        {(pen) => pane(pen, side, on(600, m), on(end, m), y0, y1, photo.show ? on(FIELD, m) : undefined, all.length ? y0 + said : undefined)}
      </Art>
      <div className={css.lead}>
        <Photo person={{ ...person, side, photo: photo.show ? person.photo : null }} {...FRAME} y0={y1 - tall} y1={y1} onError={photo.onError} />
      </div>
      <span className={css.heroCrest} style={photo.show ? { left: on(end, y0 + said / 2) - 40, top: y0 + said / 2 - 12 } : { left: (FRAME.x0 + FRAME.x1) / 2, top: mid }}>
        <Crest team={mark} size={size} />
      </span>
      {eyebrow && (
        <At x={on(FRAME.x1, y0 - 34) + 44} y={y0 - 25} w={on(end, y0 - 34) - on(FRAME.x1, y0 - 34) - (photo.show ? 300 : 60)} className={css.over}>
          <Ticked forms={eyebrow} max={26} min={22} className={card.fill} />
        </At>
      )}
      <div className={css.words}>
        {sub && (
          <At x={WORDS} y={y0 + 54} w={room(y0 + 40)} className={css.heroSub}>
            <Ticked forms={[sub, [foot?.end ?? []].flat()[0]].filter(Boolean).join(" · ")} max={31} min={22} className={card.fill} />
          </At>
        )}
        <At x={WORDS} y={y0 + 148} w={room(y0 + 110)} className={css.heroName}>
          <Name forms={title} max={104} min={56} wide={86} />
        </At>
      </div>
      {figure && (
        <At x={WORDS - 6} y={y0 + 332} w={room(y0 + 270)} high={200} className={css.number}>
          <Squeeze max={194} min={90} wide={80} className={css.fromLeft}>
            <Figure value={figure.value} whole />
            {figure.note && <Beside note={figure.note} />}
          </Squeeze>
        </At>
      )}
      {all.length > 0 && <Row items={all} left={on(photo.show ? FIELD + 50 : FRAME.x1 + 26, y1 - 75)} right={on(end, y1 - 75) - 44} top={y0 + said} />}
      {sponsor && (
        <div className={css.heroSponsor} style={{ top: y1 + 14, right: 1920 - on(end, y1 + 14) }}>
          <Sponsor sponsor={sponsor} width={sponsor.logoUrl ? 236 : Math.min(460, Math.max(236, sponsor.name.length * 12 + 64))} height={56} />
        </div>
      )}
    </Root>
  );
};

/** "41 balls": the number stands out. */
function Beside({ note }: { note: string }) {
  const [number, words] = apart(note);
  return (
    <span className={css.beside}>
      {number && <b>{number} </b>}
      {words}
    </span>
  );
}

/** What goes with it, a hair along the cut between two. */
function Row({ items, left, right, top }: { items: readonly FactItem[]; left: number; right: number; top: number }) {
  return (
    <dl className={cn(css.row, items.length > 5 ? css.many : items.length > 4 && css.more)} style={{ left, top, width: Math.min(right - left, items.length * 232) }}>
      {items.map((f) => (
        <div key={f.label} className={cn(f.strong && css.strong)}>
          <dd>
            {f.value}
            {f.note && <small>{f.note}</small>}
          </dd>
          <dt>{f.label}</dt>
        </div>
      ))}
    </dl>
  );
}
