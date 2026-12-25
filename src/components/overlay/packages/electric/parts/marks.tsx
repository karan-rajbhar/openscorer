"use client";

/** Who and what stands on a card: a player in their frame, a sponsor in a mount. */

import type { SponsorItem } from "../../../types";
import type { PersonMark } from "../../parts";
import { useImageFallback } from "../../shared/use-image-fallback";
import look from "../electric.module.css";
import { Rows } from "../letters";
import { LEAN } from "../material";
import { Frame, RIM } from "../photo";
import css from "./parts.module.css";

/** Its corners stand out of the box by a quarter of its lean, so that the face stays large. */
export function Portrait({ person, width, height }: { person: PersonMark; width: number; height: number }) {
  const out = (LEAN * height) / 4;
  return (
    <span className={css.portrait} style={{ width, height }}>
      <Frame person={person} x1={out} x2={width - out} y1={0} y2={height} mid={height / 2} rise={height * 0.1} rim={RIM.waits} scale={Math.max(0.8, Math.min(1.5, height / 200))} closed />
    </span>
  );
}

/** Any logo there is stands on white: the mount is as light as the crests' field, with a rim of metal. */
export function Sponsor({ sponsor, width, height }: { sponsor: SponsorItem; width: number; height: number }) {
  const logo = useImageFallback(sponsor.logoUrl);
  const inner = { width: width - LEAN * height - 14, height: height - 14 };
  return (
    <span className={css.sponsor} style={{ width, height }}>
      {logo.show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} onError={logo.onError} style={inner} />
      ) : (
        <Rows forms={[sponsor.name]} {...inner} max={Math.min(44, height * 0.46)} min={22} most={2} className={look.name} />
      )}
    </span>
  );
}
