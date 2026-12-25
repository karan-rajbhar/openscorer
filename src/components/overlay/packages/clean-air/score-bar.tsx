"use client";

import { useEffect, useState } from "react";
import { lastOutOf, useBar, winnerMark, type LastOut } from "../shared";
import type { OverlayElementProps } from "../types";
import { Bar } from "./bar";
import barCss from "./bar.module.css";
import { Change, useMoves } from "./change";
import { Corner } from "./corner";
import cornerCss from "./corner.module.css";
import type { JustOut } from "./said";

/** How long the bar itself says that somebody is out. */
const OUT_MS = 5000;

/** The score: along the whole edge of the picture, or as a block in its corner. */
export function ScoreBar(props: OverlayElementProps["scoreBug"]) {
  const bar = useBar(props);
  const out = useOut(bar.play?.wickets, lastOutOf(props.state));
  const moves = useMoves();
  const { left, play, phase } = bar;
  const [Form, css] = props.layout === "compact" ? [Corner, cornerCss] : [Bar, barCss];
  return (
    <div className={css.score} data-place={props.layout} data-still={moves ? undefined : ""}>
      {/* When the sides change ends, and before and after the match, it comes anew. */}
      <Change id={`${play ? "play" : phase}-${left.no}`} className={css.whole} comes={css.again!} goes={css.shuts!}>
        <Form bar={bar} out={out} first={phase === "break" ? left.no : (winnerMark(props.state)?.no ?? null)} />
      </Change>
    </div>
  );
}

function useOut(wickets: number | undefined, last: LastOut | null): JustOut | null {
  const [seen, setSeen] = useState({ wickets, fell: false });
  if (seen.wickets !== wickets) setSeen({ wickets, fell: (wickets ?? 0) > (seen.wickets ?? wickets ?? 0) });
  useEffect(() => {
    if (!seen.fell) return;
    const timer = setTimeout(() => setSeen((s) => ({ ...s, fell: false })), OUT_MS);
    return () => clearTimeout(timer);
  }, [seen]);
  return seen.fell ? { ...last, no: wickets ?? 0 } : null;
}
