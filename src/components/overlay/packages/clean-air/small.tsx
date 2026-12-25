"use client";

/** The two that stand beside the score for hours: the sponsor's corner, and the running text. */

import type { SponsorItem } from "../../types";
import { Crawl, TICKER } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import type { OverlayElementProps } from "../types";
import { Painted } from "./canvas";
import { Change, useMoves } from "./change";
import { useAir, type Dye } from "./colours";
import { Plate, type Field } from "./fields";
import { Narrow } from "./narrow";
import { fall, veil, type Ctx, type Material } from "./paint";
import { field, seam } from "./plate";
import css from "./small.module.css";
import { paintBall } from "./wave";

/** Another sponsor's turn: the plate closes, and opens with them. */
export function Corner({ sponsor, layout }: OverlayElementProps["sponsors"]) {
  const moves = useMoves();
  return (
    <div className={css.corner} data-place={layout} data-still={moves ? undefined : ""}>
      <Change id={sponsor.id} className={css.sponsor} comes={css.comes!} goes={css.goes!}>
        <Sponsor sponsor={sponsor} />
      </Change>
    </div>
  );
}

export function Sponsor({ sponsor: { name, tagline, logoUrl } }: { sponsor: SponsorItem }) {
  const img = useImageFallback(logoUrl ?? null);
  const said: Field = {
    mat: "ink",
    node: (
      <span className={css.said}>
        <Narrow forms={name} size={30} least={22} wide={96} narrow={76} hug={360} className={css.name} />
        {tagline && <Narrow forms={tagline} size={21} least={19} wide={94} narrow={76} hug={360} className={css.tagline} />}
      </span>
    ),
  };
  // eslint-disable-next-line @next/next/no-img-element
  const logo: Field = { mat: "pearl", node: <img src={logoUrl} alt="" onError={img.onError} className={css.logo} /> };
  return <Plate leans="left" rows={[img.show ? [logo, said] : [said]]} heights={[84]} />;
}

/** Along the picture's foot, out of the ball on its left. */
export function RunningText({ text }: OverlayElementProps["ticker"]) {
  const air = useAir();
  const moves = useMoves();
  return (
    <div className={css.text} style={{ height: TICKER.height }} data-still={moves ? undefined : ""}>
      <Painted y={-8} width={1920} height={TICKER.height + 8} paint={paintLine} from={{ ink: air.material("ink"), one: air.side(1), two: air.side(2) }} />
      <Crawl text={text} className={css.crawl} />
      <Painted y={-8} width={150} height={TICKER.height + 8} paint={paintHead} from={{ pearl: air.material("pearl"), thread: air.side(1).live }} />
    </div>
  );
}

const H = TICKER.height;

/** Ink with a fine line of both sides' colours over it. */
function paintLine(ctx: Ctx, { ink, one, two }: { ink: Material; one: Dye; two: Dye }) {
  ctx.fillStyle = fall(ctx, 0, H, [[0, ink.face[0]], [0.5, ink.face[1]], [1, ink.face[2]]]);
  ctx.fillRect(0, 0, 1920, H);
  const both = ctx.createLinearGradient(0, 0, 1920, 0);
  for (const [at, colour] of [[0, one.live], [0.42, one.live], [0.58, two.live], [1, two.live]] as const) both.addColorStop(at, colour);
  ctx.fillStyle = both;
  ctx.fillRect(0, -4, 1920, 4);
  ctx.fillStyle = veil("#ffffff", 0.4);
  ctx.fillRect(0, 0, 1920, 1.4);
}

/** What the text runs under at its end. */
function paintHead(ctx: Ctx, { pearl, thread }: { pearl: Material; thread: string }) {
  const cut = { mid: 96, lean: 18 };
  field(ctx, { y: 0, h: H, left: { x: -20 }, right: cut }, pearl);
  seam(ctx, { y: 0, h: H }, cut.mid, cut.lean);
  paintBall(ctx, { x: 52, y: H / 2 - 1, r: 16, thread });
}
