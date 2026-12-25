"use client";

import { Fragment } from "react";
import type { SponsorItem } from "../../../types";
import { Fit } from "../../shared";
import { LEAN } from "../draw";
import { inTwo } from "../letters";
import { longest } from "./figure";
import css from "./parts.module.css";
import { sheetOf } from "./portrait";

/** A sponsor on a sheet of light steel: their logo, else their name. */
export function Sponsor({ sponsor, width, height }: { sponsor: SponsorItem; width: number; height: number }) {
  const low = height < 100;
  const room = width - 2 * height * (low ? 1 : 0.3) * LEAN - (low ? 8 : 24);
  // On a large sheet a long name takes two lines.
  const lines = low || sponsor.name.length < 23 ? [sponsor.name] : inTwo(sponsor.name);
  return (
    <span className={css.sponsor} style={{ width, height }}>
      {!low && <span className={css.rim} style={{ clipPath: sheetOf(height) }} />}
      <span className={css.steel} style={{ inset: low ? 0 : 3, clipPath: sheetOf(height) }} />
      {sponsor.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} style={{ maxWidth: room, maxHeight: height * 0.76 }} />
      ) : (
        <Fit forms={longest(lines)} max={Math.min(lines.length > 1 ? 46 : 58, height * 0.46)} min={22} style={{ width: room, textAlign: "center", lineHeight: 1.2 }}>
          {() =>
            lines.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </Fragment>
            ))
          }
        </Fit>
      )}
    </span>
  );
}
