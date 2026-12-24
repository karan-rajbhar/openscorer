"use client";

import * as React from "react";
import { X } from "lucide-react";
import { spokenOver, type OverEvent, type OverStories } from "~/lib/ball-feed";
import {
  fullestOver,
  overNear,
  oversTold,
  placeOf,
  stepOver,
  TIP_PX,
  underFinger,
  type Seen,
} from "~/lib/over-touch";
import { cn } from "~/lib/utils";
import { BallChip } from "./ball";
import { Button } from "./button";
import type { SeriesKey } from "./charts";

/*
 * What happened in an over of a chart: a card over the page that points at the
 * over. The mouse brings it up and a click keeps it, a finger taps or goes
 * along the chart, the arrow keys go over by over. The same over again, its
 * cross, Escape or a tap elsewhere puts it away. Its words are in
 * `~/lib/ball-feed` and where it lies in `~/lib/over-touch`, as in the app.
 */

/** A side of a chart; with `stories` its overs can be asked for. */
export interface ToldSide {
  key: string;
  /** Short, as the card has it: "RTG". */
  label: string;
  series: SeriesKey;
  /** In full, for who hears it. */
  name?: string;
  stories?: OverStories;
}

interface Open {
  over: number;
  /** It stays when the mouse leaves. */
  kept: boolean;
  /** It goes from over to over: as high as the fullest one needs, so that it does not jump. */
  moves: boolean;
  /** How low in the chart the finger is, which must not cover it. */
  y: number;
  /** Where the page is seen from, counted from the chart's top. */
  top: number;
  /** By how much text is drawn larger than usual. */
  large: number;
}

/** Less is a finger that is not quite still. */
const SLIDE_PX = 6;
const STEPS: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};

/** Asked at every step, as the page may have been scrolled since. The card keeps to the one the chart is on. */
function lieOf(chart: Element): Pick<Open, "top" | "large"> {
  const { top } = chart.getBoundingClientRect();
  const pinned = parseFloat(getComputedStyle(chart).scrollMarginTop) || 0;
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return { top: pinned - top, large: root / 16 || 1 };
}

/** `scroll-mt`: what is pinned over the page ends there, for `lieOf` and for who comes by keys. */
const DRAWING =
  "cursor-pointer select-none scroll-mt-[calc(var(--pinned-top,0px)+var(--pinned-tabs,0px)+var(--pinned-jumps,0px)+0.5rem)] rounded-lg outline-hidden *:pointer-events-none focus-visible:ring-2 focus-visible:ring-ring";

/** `close` at Escape and at a tap outside of `frame`. */
function useAway(
  isOpen: boolean,
  frame: React.RefObject<HTMLElement | null>,
  close: () => void,
) {
  const leave = React.useEffectEvent(close);
  React.useEffect(() => {
    if (!isOpen) return;
    // Up and not down: a finger that scrolls the page never comes up here.
    const away = (e: PointerEvent) => {
      if (!frame.current?.contains(e.target as Node)) leave();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    document.addEventListener("pointerup", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerup", away);
      document.removeEventListener("keydown", escape);
    };
  }, [isOpen, frame]);
}

/** What the chart's frame and drawing need for it; null when no ball is known. */
export function useOverStory({
  frame,
  wide,
  sides,
  overAt,
  x,
}: {
  frame: React.RefObject<HTMLElement | null>;
  /** On the screen: another one once the phone is turned. */
  wide: number;
  sides: readonly ToldSide[];
  /** The over under the pointer, and a part of it. */
  overAt: (e: React.MouseEvent<SVGSVGElement>) => number;
  /** Where an over is, in px from the frame's left. */
  x: (over: number) => number;
}) {
  const [at, setAt] = React.useState<Open | null>(null);
  /** The touch going on, or the last one; null for the mouse. */
  const touch = React.useRef<{
    x: number;
    y: number;
    before: Open | null;
    slides: boolean;
  } | null>(null);
  const known = sides.flatMap(({ stories, name, ...side }) =>
    stories ? [{ ...side, name: name ?? side.label, stories }] : [],
  );
  const told = oversTold(known);
  // Its only ball may have been taken back.
  const open = at && told.includes(at.over) ? at : null;

  const close = () => setAt(null);
  useAway(open !== null, frame, close);
  if (told.length === 0) return null;

  const show = (
    chart: Element,
    over: number | null,
    how: Pick<Open, "kept" | "moves" | "y">,
  ) => setAt(over === null ? null : { over, ...how, ...lieOf(chart) });
  /** From the chart's top; the mouse may be anywhere in it by the next step. */
  const down = (e: React.MouseEvent, y: number) =>
    y - e.currentTarget.getBoundingClientRect().top;

  return {
    over: open?.over ?? null,
    frame: {
      // The page's tabs do not turn with it.
      "data-no-swipe": "",
      onPointerLeave: () => setAt((now) => (now?.kept ? now : null)),
      onBlur: (e: React.FocusEvent) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          close();
        }
      },
    },
    drawing: {
      role: "slider",
      tabIndex: 0,
      "aria-valuemin": 0,
      "aria-valuemax": told.at(-1),
      "aria-valuenow": open?.over ?? 0,
      "aria-valuetext": open ? spokenOver(open.over, known) : "All overs",
      className: DRAWING,
      onPointerDown: (e: React.PointerEvent) => {
        touch.current =
          e.pointerType === "mouse"
            ? null
            : { x: e.clientX, y: e.clientY, before: open, slides: false };
      },
      onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
        const over = overNear(told, overAt(e));
        if (e.pointerType === "mouse") {
          if (open?.kept || open?.over === over) return;
          show(e.currentTarget, over, {
            kept: false,
            moves: true,
            y: -Infinity,
          });
          return;
        }
        const from = touch.current;
        if (!from || !e.buttons) return;
        const across = Math.abs(e.clientX - from.x);
        const up = Math.abs(e.clientY - from.y);
        if (!from.slides && (across < SLIDE_PX || across < up)) return;
        from.slides = true;
        if (open?.over === over) return;
        show(e.currentTarget, over, {
          kept: true,
          moves: true,
          y: down(e, from.y),
        });
      },
      // The page scrolls instead.
      onPointerCancel: () => {
        if (touch.current) setAt(touch.current.before);
      },
      onClick: (e: React.MouseEvent<SVGSVGElement>) => {
        const from = touch.current;
        if (from?.slides) return;
        const over = overNear(told, overAt(e));
        if (open?.kept && open.over === over) return close();
        show(e.currentTarget, over, {
          kept: true,
          moves: !from,
          y: from ? down(e, from.y) : -Infinity,
        });
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        const by = STEPS[e.key];
        const next = by
          ? stepOver(told, open?.over ?? null, by)
          : e.key === "Home"
            ? told[0]
            : e.key === "End"
              ? told.at(-1)
              : undefined;
        if (next === undefined) return;
        e.preventDefault();
        show(e.currentTarget, next, { kept: true, moves: true, y: -Infinity });
      },
    },
    card: open && (
      <OverStory
        // Somewhere else on the screen it finds its place anew.
        key={`${open.top} ${open.y} ${wide}`}
        open={open}
        wideAs={wide}
        full={open.moves ? fullestOver(told, known) : null}
        sides={known}
        x={x(open.over)}
        onClose={() => {
          close();
          // The cross goes with the card, and with it where a screen reader is.
          frame.current
            ?.querySelector<SVGElement>('[role="slider"]')
            ?.focus({ preventScroll: true });
        }}
      />
    ),
  };
}

type Known = Omit<ToldSide, "stories"> & { stories: OverStories };

/** The tip: a square on its corner, its lower half between the card and the chart. */
const TIP = Math.floor(TIP_PX * Math.SQRT2);

function OverStory({
  open: { over, kept, top: from, y, large },
  wideAs,
  full,
  sides,
  x,
  onClose,
}: {
  open: Open;
  /** The chart. */
  wideAs: number;
  /** The over with most to tell, for a card that goes from over to over. */
  full: number | null;
  sides: readonly Known[];
  x: number;
  onClose: () => void;
}) {
  const card = React.useRef<HTMLDivElement>(null);
  const [tall, setTall] = React.useState(0);
  const [aside, setAside] = React.useState(false);
  const seen = React.useMemo<Seen>(
    () => ({ left: -16, right: wideAs + 16, top: from }),
    [wideAs, from],
  );
  // Before it is painted, so that it is never seen to move to its place.
  React.useLayoutEffect(() => {
    const high = card.current?.offsetHeight ?? 0;
    setTall(high);
    if (underFinger(high, seen, y)) setAside(true);
    // `sides` is new whenever the chart is drawn, with the over or a new ball.
  }, [sides, aside, seen, y]);
  const { left, wide, tip, top } = placeOf({ x, seen, large, tall, aside });
  return (
    <div
      ref={card}
      data-over-story=""
      className={cn(
        "absolute z-5 space-y-1.5 wrap-break-word rounded-xl bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-float ring-1 ring-border/60",
        // The mouse can go up to it, over the gap below it.
        top === null
          ? "bottom-full after:absolute after:inset-x-0 after:top-full after:h-2"
          : !kept && "pointer-events-none",
      )}
      style={
        top === null
          ? { left, width: wide, marginBottom: TIP_PX }
          : { left, width: wide, top }
      }
    >
      {tip !== null && (
        <span
          aria-hidden="true"
          className="absolute rotate-45 border-b border-r border-border/60 bg-popover"
          style={{
            left: tip - TIP / 2,
            bottom: -TIP / 2,
            width: TIP,
            height: TIP,
          }}
        />
      )}
      <div className="flex min-h-6 items-center justify-between">
        <p className="font-score text-sm font-semibold tabular-nums">
          Over {over}
        </p>
        {kept && (
          // By keys it is Escape.
          <Button
            variant="ghost"
            size="icon-sm"
            tabIndex={-1}
            aria-label="Close"
            onClick={onClose}
            className="-my-1.5 -mr-2"
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      {/* Both in one place: the higher one makes the room. */}
      <div className="grid grid-cols-1">
        {full !== null && (
          <div className="invisible col-start-1 row-start-1">
            <Told over={full} sides={sides} />
          </div>
        )}
        <div className="col-start-1 row-start-1">
          <Told over={over} sides={sides} />
        </div>
      </div>
    </div>
  );
}

const EVENT: Record<OverEvent["kind"], string> = {
  wicket: "bg-wicket text-wicket-foreground",
  milestone: "bg-primary-soft text-primary-soft-foreground",
  quiet: "bg-muted text-muted-foreground",
};

/** Every side that batted in it: the score after it and its runs, who got out and how, the balls, the bowler. */
function Told({ over, sides }: { over: number; sides: readonly Known[] }) {
  return sides.map(({ key, label, series, stories }) => {
    const story = stories.get(over);
    if (!story) return null;
    return (
      <div
        key={key}
        className="space-y-1.5 border-border not-first:mt-2 not-first:border-t not-first:pt-2"
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="flex max-w-full grow items-center gap-2 text-sm font-semibold">
            <span
              aria-hidden="true"
              className={cn(
                "h-[3px] w-4 shrink-0 rounded-full",
                series === 1 ? "bg-series-1" : "bg-series-2",
              )}
            />
            <span className="min-w-0">{label}</span>
            <span className="font-score tabular-nums">{story.score}</span>
          </p>
          <p className="font-score tabular-nums text-muted-foreground">
            {story.sum}
          </p>
        </div>
        {story.events.map((event, i) => (
          <p key={i} className="flex gap-2">
            <span
              className={cn(
                "h-4 min-w-7 shrink-0 rounded-full px-1 text-center font-score font-semibold leading-4 tabular-nums",
                EVENT[event.kind],
              )}
            >
              {event.mark}
            </span>
            <span className="min-w-0 tabular-nums">{event.text}</span>
          </p>
        ))}
        <ol className="flex flex-wrap gap-1">
          {[...story.balls].reverse().map((b) => (
            <li key={b.id} className="flex">
              <BallChip size="sm" kind={b.kind} label={b.label} />
            </li>
          ))}
        </ol>
        {story.bowlers && (
          <p className="tabular-nums text-muted-foreground">
            Bowling: {story.bowlers}
          </p>
        )}
      </div>
    );
  });
}
