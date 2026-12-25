"use client";

import type { CSSProperties } from "react";
import type { FactItem, HeroProps, LookParts } from "../../parts";
import { useImageFallback } from "../../shared/use-image-fallback";
import { Painted } from "../canvas";
import { useMoves } from "../change";
import { useAir } from "../colours";
import { Plate } from "../fields";
import { Medal } from "../medal";
import { Narrow } from "../narrow";
import type { Shape } from "../paint";
import { Photo } from "../photo";
import { Sponsor } from "../small";
import { asideAt, cutAt, paintNight, paintPanel, paintPlates, paintSeam, type Plan } from "./hero-paint";
import css from "./hero.module.css";
import { useMeasured } from "./measured";

const LEFT = 150;
const HEAD = 190;

/** As high as what there is to say, in the middle of the picture. */
function planOf(facts: number, figure: boolean): Plan & { rows: number[] } {
  // Five of them: three over two.
  const rows = facts > 3 ? [Math.ceil(facts / 2), Math.floor(facts / 2)] : facts ? [facts] : [];
  const body = facts > 3 ? 390 : facts || figure ? 270 : 0;
  const head = body ? HEAD : 300;
  const h = head + body;
  const photo = LEFT + h * (facts > 3 ? 0.76 : 0.84);
  return { y: Math.round((1080 - h) / 2), h, head, body, rows, lean: h * 0.19, cuts: { photo, facts: figure && facts ? photo + 440 : null, end: 1716 } };
}

/** One person, large: their photo (or their side's crest on its silk), the name on silk, the one number on ink, the rest on pearl. */
export const Hero: LookParts["Hero"] = ({ label, person, side, crest, eyebrow, title, sub, figure, facts, foot, sponsor }) => {
  const air = useAir();
  const moves = useMoves();
  const img = useImageFallback(person.photo);
  const [name, { width }] = useMeasured<HTMLSpanElement>();
  const items = [...facts, ...(foot?.facts ?? [])].slice(0, 8);
  const plan = planOf(items.length, !!figure);
  const { y, h, head, cuts, lean } = plan;
  const dye = air.side(side);
  const frame: Shape = { y, h, left: { x: LEFT, round: 2 }, right: cutAt(plan, cuts.photo), round: 2 };
  const text = Math.round(cuts.photo + lean / 2 + 40);
  return (
    <section aria-label={label} className={css.hero} data-still={moves ? undefined : ""}>
      <span className={css.night}>
        <Painted width={1920} height={1080} paint={paintNight} from={{ one: dye, two: air.side(side === 1 ? 2 : side === 2 ? 1 : null) }} />
      </span>
      <span className={css.photo}>
        {img.show ? (
          <Photo src={person.photo!} onError={img.onError} shape={frame} ground={dye.silk} />
        ) : (
          <>
            <Painted x={LEFT} y={y} width={cuts.photo - LEFT + lean} height={h} pad={40} paint={paintPanel} from={{ shape: frame, dye }} />
            {crest && (
              <span className={css.crest} style={{ left: (LEFT + cuts.photo) / 2, top: y + h / 2 }}>
                <Medal team={crest} size={Math.round(h * 0.6)} />
              </span>
            )}
          </>
        )}
      </span>
      <span className={css.plates}>
        <Painted x={cuts.photo - lean} y={y} width={cuts.end - cuts.photo + 2 * lean} height={h} pad={40} paint={paintPlates} from={{ plan, zone: text + (width || 400) + 66, rows: plan.rows, ink: air.material("ink"), pearl: air.material("pearl"), lamp: air.lamp, dye }} />
        <Painted x={cuts.photo - lean} y={y} width={2 * lean} height={h} paint={paintSeam} from={plan} />
      </span>
      <span ref={name} className={css.name} style={{ left: text, top: y, height: head, color: dye.on }}>
        <Narrow forms={title} size={86} least={50} wide={100} narrow={76} hug={620} className={css.title} />
        {sub && <Narrow forms={sub} size={34} least={26} wide={98} narrow={78} hug={620} className={css.sub} />}
      </span>
      {eyebrow && (
        <span className={css.eyebrow} style={{ right: 1920 - cuts.end + (img.show ? 110 : 30), top: y, height: head }}>
          <Narrow forms={eyebrow.split(" · ")} size={27} least={23} wide={96} narrow={76} hug={330} />
        </span>
      )}
      {crest && img.show && (
        <span className={css.corner} style={{ left: cuts.end + 4, top: y + 44 }}>
          <Medal team={crest} size={168} />
        </span>
      )}
      <Under plan={plan} figure={figure} items={items} />
      {foot?.end && (
        <span className={css.end} style={{ top: y + h + 24 }}>
          <Plate leans="both" rows={[[{ mat: "call", node: <Narrow forms={foot.end} size={38} least={28} wide={98} narrow={78} hug={1300} className={css.sub} /> }]]} heights={[76]} />
        </span>
      )}
      {sponsor && (
        <span className={css.sponsor}>
          <Sponsor sponsor={sponsor} />
        </span>
      )}
    </section>
  );
};

/** The one number, and the facts beside it in columns that lean with the S. */
function Under({ plan, figure, items }: { plan: Plan & { rows: number[] }; figure: HeroProps["figure"]; items: readonly FactItem[] }) {
  const { y, head, body, rows, cuts } = plan;
  const top = y + head;
  const [from, to] = [cuts.facts ?? cuts.photo, cuts.end];
  const wide = figure ? (items.length ? cuts.facts! : cuts.end) - cuts.photo : 0;
  const large = rows.length > 1 ? 180 : 132;
  return (
    <>
      {figure && (
        <span className={css.figure} style={{ left: cuts.photo, width: wide, top, height: body, transform: `translateX(${asideAt(plan, top + body / 2)}px)` }}>
          <Narrow forms={figure.value} size={large} least={64} wide={106} narrow={76} hug={wide - 80} className={css.value} />
          {figure.note && <span className={css.note}>{figure.note}</span>}
        </span>
      )}
      <dl className={css.facts} style={{ left: from, width: to - from, top, height: body }}>
        {rows.map((columns, r) => (
          <div key={r} className={css.row} style={{ transform: `translateX(${asideAt(plan, top + (body * (r + 0.5)) / rows.length)}px)` }}>
            {items.slice(r ? rows[0] : 0, r ? undefined : columns).map((f, i) => (
              <div key={f.label} className={css.fact} style={{ "--i": r * 4 + i } as CSSProperties}>
                <dd className={css.number} data-strong={f.strong ? "" : undefined}>
                  <Narrow forms={String(f.value)} size={72} least={40} wide={102} narrow={76} hug={(to - from) / columns - 44} />
                </dd>
                <dt className={css.label}>
                  {f.label}
                  {f.note && <span className={css.more}>{f.note}</span>}
                </dt>
              </div>
            ))}
          </div>
        ))}
      </dl>
    </>
  );
}
