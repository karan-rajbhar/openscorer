"use client";

/** The strong line of a card, in the enamel of the side it is about; one about no side is lit. */

import type { ComponentProps } from "react";
import type { LookParts } from "../../parts";
import { Fit } from "../../shared/fit";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Words } from "../letters";
import css from "./faces.module.css";
import { Plate } from "./plate";

export function Banner({ side, text, crest, figure }: ComponentProps<LookParts["Banner"]>) {
  const forms = typeof text === "string" ? [text] : text;
  const lit = !side && !crest;
  return (
    <div className={css.banner} style={{ color: lit ? el("tile-ink") : paint(side ?? null)("on") }}>
      {lit ? <Plate kind="lit" /> : <Plate kind="enamel" side={side ?? null} />}
      {crest && <Crest team={crest} size={90} style={{ margin: "0 -6px 0 -14px" }} />}
      <Fit forms={forms} max={40} min={25} className={look.name} style={{ flex: "1 1 0" }}>
        {(i) => <Words text={forms[i]!} />}
      </Fit>
      {figure && (
        <span className={css.sum}>
          <b className={look.num} style={{ fontSize: 50 }}>
            {figure.value}
          </b>
          {figure.note && (
            <span className={look.lab} style={{ fontSize: 26 }}>
              {figure.note}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
