"use client";

import type { SponsorItem } from "../../../types";
import { Fit } from "../../shared";
import css from "./parts.module.css";

/** A sponsor on a plate of light steel, cut at both ends: their logo, else their name. */
export const Sponsor = ({ sponsor, width, height }: { sponsor: SponsorItem; width: number; height: number }) => (
  <span className={css.sponsor} style={{ width, height }}>
    <span className={css.steel} />
    {sponsor.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={sponsor.logoUrl} alt={sponsor.name} style={{ maxWidth: width - height * 0.6 - 20, maxHeight: height * 0.76 }} />
    ) : (
      <Fit forms={sponsor.name} max={Math.min(54, height * 0.46)} min={22} style={{ width: width - height * 0.5 - 24, textAlign: "center" }} />
    )}
  </span>
);
