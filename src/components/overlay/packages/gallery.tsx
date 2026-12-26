"use client";

/**
 * The overlay gallery (`/overlay/gallery`, dev only): any element of any
 * look, drawn from the demo match at 1920x1080 over a camera-like picture,
 * so a look can be built and screenshotted without Firebase.
 *
 * `?package=<id>&element=<name>&state=<pre|first|live|break|result>`
 * plus `data` (normal, long, alone, photos, bare: `gallery-data.ts`),
 * `variant` (an element's variant: strap / card / figures / split /
 * career / tournament / team1 / team2 / batting / single / double /
 * baseline / last_out), `kind` (a sting: four, six, wicket, fifty, hundred,
 * three_for, five_for, hat_trick, free_hit; a break: drinks, rain_delay,
 * timeout, innings_break, powerplay), `layout` (where the score bar sits:
 * bottom, top, compact; lower thirds keep clear of it), `colours`
 * (the producer's own two, `0f4c81-ffb020`), `turn` (0, 1, 2 …: what the
 * strip under the score says) and `bg=day|night`. Without `element`, an
 * index of links. `element=look`: the picture a look is chosen by
 * ({@link LookFrame}).
 */

import Link from "next/link";
import type { OwnColours } from "../overlay-themes";
import { strikerNow } from "../auto-graphics";
import { inningsTeamName, overlayPhaseOf } from "./shared/facts";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
  LayoutMode,
  LiveMatchState,
} from "../types";
import { OverlayElement } from "./element";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch, type GalleryData, type GalleryState } from "./gallery-data";
import { PACKAGE_MANIFEST } from "./manifest";
import { OverlayPackageScope, resolveOverlayPackage } from "./registry";
import { InfoTurnContext } from "./shared/info";
import { scoreText } from "./shared/marks";
import {
  OVERLAY_ELEMENTS,
  type BreakKind,
  type ElementBaseProps,
  type OverlayElementId,
  type OverlayElementProps,
  type StingKind,
} from "./types";

/** The state an element shows by default (where it has something to say). */
const DEFAULT_STATE: Partial<Record<OverlayElementId, GalleryState>> = {
  toss: "pre",
  matchIntro: "pre",
  playingXi: "pre",
  projectedScore: "first",
  inningsBreak: "break",
  result: "result",
  playerOfTheMatch: "result",
  matchSummary: "result",
};

export function galleryStateOf(
  element: OverlayElementId,
  requested?: string | null,
): GalleryState {
  return (GALLERY_STATES as readonly string[]).includes(requested ?? "")
    ? (requested as GalleryState)
    : (DEFAULT_STATE[element] ?? "live");
}

const STING: Record<StingKind, Omit<ActiveEventSting, "id" | "durationMs">> = {
  four: { type: "four", kind: "four", title: "Four" },
  six: { type: "six", kind: "six", title: "Six" },
  wicket: { type: "wicket", kind: "wicket", title: "Wicket" },
  fifty: { type: "milestone", kind: "fifty", title: "Fifty" },
  hundred: { type: "milestone", kind: "hundred", title: "Hundred" },
  three_for: { type: "milestone", kind: "three_for", title: "Three wickets" },
  five_for: { type: "milestone", kind: "five_for", title: "Five wickets" },
  hat_trick: { type: "milestone", kind: "hat_trick", title: "Hat-trick" },
  free_hit: {
    type: "free_hit",
    kind: "free_hit",
    title: "Free hit",
    subtitle: "No-ball called",
    detail: "Next delivery is a free hit",
  },
  milestone: { type: "milestone", kind: "milestone", title: "Milestone" },
};

/** What a bowler did. */
/** What a bowler has done by then: wickets, runs, balls. */
const BOWLED: Partial<Record<StingKind, [number, number, number]>> = { three_for: [3, 24, 21], five_for: [5, 31, 23], hat_trick: [4, 26, 22] };
/** What a batter has: runs, balls, fours, sixes. */
const BATTED: Partial<Record<StingKind, [number, number, number, number]>> = { six: [34, 28, 5, 1], fifty: [52, 38, 5, 2], hundred: [103, 61, 9, 5] };

const TICKER_TEXT =
  "Next match: Hillside Comets v Eastgate Owls, Saturday 9.30am at Hillside Recreation Ground";

const BREAK_KINDS: BreakKind[] = [
  "drinks",
  "rain_delay",
  "timeout",
  "innings_break",
  "powerplay",
];

const strap = (s: Omit<ActiveLowerThirdStrap, "id">): ActiveLowerThirdStrap => ({
  id: `gallery-${s.type}`,
  durationMs: -1,
  ...s,
});

export interface GalleryOptions {
  state: GalleryState;
  data?: GalleryData;
  variant?: string | null;
  kind?: string | null;
  /** Where the score bar sits (default bottom). */
  layout?: string | null;
}

export const GALLERY_LAYOUTS: readonly LayoutMode[] = [
  "bottom",
  "top",
  "compact",
];

/** A layout from the URL; bottom when absent or unknown. */
export function galleryLayoutOf(requested?: string | null): LayoutMode {
  return (GALLERY_LAYOUTS as readonly string[]).includes(requested ?? "")
    ? (requested as LayoutMode)
    : "bottom";
}

/** An element's props from the demo match. */
export function galleryElementProps<E extends OverlayElementId>(
  element: E,
  options: GalleryOptions,
): OverlayElementProps[E] {
  const { state, match, snapshots, sponsors, career } = galleryMatch(
    options.state,
    options.data ?? "normal",
  );
  const base: ElementBaseProps = {
    state,
    match,
    snapshots,
    layout: galleryLayoutOf(options.layout),
    sponsor: sponsors[0]!,
  };
  const v = options.variant ?? undefined;
  const innings = [...(match.innings ?? [])];
  const current =
    innings.find((i) => i.innings_number === state.innings_number) ??
    innings[innings.length - 1]!;
  const teamName = inningsTeamName(state, current, match.team1_id);
  const fielding =
    teamName === state.team1_name ? state.team2_name : state.team1_name;
  const props: { [K in OverlayElementId]: () => OverlayElementProps[K] } = {
    scoreBug: () => ({
      ...base,
      sponsorLine: `Brought to you by ${sponsors[0]!.name}`,
      phase: overlayPhaseOf(state),
    }),
    batterLowerThird: () => ({
      ...base,
      slot: v === "last_out" ? "last_out" : "striker",
      variant: v === "figures" ? "figures" : "strap",
      strap:
        v === "figures"
          ? null
          : strap({ type: v === "last_out" ? "last_wicket" : "batsman", title: "" }),
    }),
    bowlerLowerThird: () => ({
      ...base,
      variant: v === "figures" ? "figures" : "strap",
      strap: v === "figures" ? null : strap({ type: "bowler", title: "" }),
    }),
    newBatter: () => ({
      ...base,
      strap: strap({
        type: "new_batter",
        badge: "New batter",
        title: state.striker_name ?? "New batter",
        subtitle: `In at ${scoreText(state.total_runs, state.total_wickets)}`,
      }),
    }),
    newBowler: () => ({
      ...base,
      strap: strap({
        type: "new_bowler",
        badge: "Bowling",
        title: state.current_bowler_name ?? "Bowler",
        subtitle: "Into the attack",
      }),
    }),
    partnership: () => ({
      ...base,
      variant: v === "card" || v === "split" ? v : "strap",
      strap: strap({ type: "partnership", title: "" }),
    }),
    chase: () => ({ ...base, strap: strap({ type: "target", title: "" }) }),
    thisOver: () => ({
      ...base,
      variant: v === "card" ? "card" : "strap",
      strap: strap({
        type: "over_end",
        badge: `End of over ${state.current_over ?? 0}`,
        title: `${state.this_over_runs ?? 0} runs`,
        subtitle: state.current_bowler_name
          ? `Bowler ${state.current_bowler_name}`
          : undefined,
        // The live row has no balls of an over that has ended.
        detail: state.this_over_balls || undefined,
      }),
    }),
    sting: () => {
      const kind = (options.kind ?? "four") as StingKind;
      const s = STING[kind] ?? STING.four;
      const [wickets, conceded, bowled] = BOWLED[kind] ?? [];
      const [runs, balls, fours, sixes] = BATTED[kind] ?? [];
      const out = kind === "wicket" ? state.last_wicket : null;
      const about: ActiveEventSting["about"] = out
        ? { ...out, wickets: null, fours: 3, sixes: 1, out: { dismissal_type: out.dismissal_type, bowler_name: out.bowler_name, fielder_name: state.last_ball_fielder ?? null } }
        : wickets
          ? { player_id: state.bowler_id ?? null, name: state.current_bowler_name, wickets, runs: conceded!, balls: bowled! }
          : { ...strikerNow(state)!, ...(runs && { runs, balls, fours, sixes }) };
      return {
        ...base,
        kind: s.kind ?? "four",
        sting: {
          id: `gallery-${kind}`,
          durationMs: 600_000,
          about,
          subtitle: about.name ?? undefined,
          detail: wickets ? `${wickets}-${conceded}` : `${about.runs} (${about.balls})`,
          ...s,
        },
      };
    },
    scorecard: () => ({
      ...base,
      innings: current,
      teamName,
      full: v !== "batting",
    }),
    bowlingCard: () => ({ ...base, innings: current, teamName: fielding ?? "" }),
    fallOfWickets: () => ({ ...base, innings: current, teamName }),
    playingXi: () => ({
      ...base,
      side: v === "team1" ? 1 : v === "team2" ? 2 : null,
    }),
    toss: () => base,
    matchIntro: () => base,
    playerProfile: () => ({
      ...base,
      slot: "striker",
      mode: v === "tournament" ? "tournament" : "career",
      profile: career,
    }),
    pointsTable: () => ({ ...base, table: snapshots.pointsTable! }),
    leaderboard: () => ({ ...base, board: snapshots.leaderboard! }),
    nextFixture: () => ({ ...base, fixture: snapshots.nextFixture! }),
    result: () => ({ ...base, innings }),
    matchSummary: () => ({ ...base, innings }),
    inningsBreak: () => ({ ...base, innings }),
    playerOfTheMatch: () => ({ ...base, innings }),
    winPredictor: () => ({
      ...base,
      variant: v === "strap" ? "strap" : "card",
      strap: strap({ type: "win_predictor", title: "" }),
    }),
    projectedScore: () => ({
      ...base,
      variant: v === "strap" ? "strap" : "card",
      strap: strap({ type: "win_predictor", title: "" }),
    }),
    breakStrap: () => {
      const kind = (
        BREAK_KINDS.includes(options.kind as BreakKind) ? options.kind : "drinks"
      ) as BreakKind;
      return {
        ...base,
        ...(kind === "powerplay" && {
          state: { ...base.state, powerplay: { end_over: 6 } },
        }),
        kind,
        variant: v === "card" ? "card" : "strap",
        strap: strap({ type: kind, title: "" }),
      };
    },
    message: () => ({
      ...base,
      strap: strap({
        type: "message",
        form:
          v === "single" || v === "baseline" || v === "double" ? v : "double",
        badge: "Notice",
        title: "Play resumes at 3.40pm",
        subtitle: "Lunch is being taken. Both sides return after 40 minutes.",
      }),
    }),
    sponsors: () => ({ ...base, sponsor: sponsors[0]! }),
    sponsorWall: () => ({ ...base, sponsors }),
    ticker: () => ({
      ...base,
      text: TICKER_TEXT,
    }),
    comparison: () => base,
    runsPerOver: () => base,
    worm: () => base,
    runRates: () => base,
    wagonWheel: () => ({ ...base, batterId: state.striker_id ?? null }),
  };
  return props[element]() as OverlayElementProps[E];
}

/** A stand-in camera picture: a day ground or a night one. */
function Backdrop({ night }: { night: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0"
      style={{
        background: night
          ? "radial-gradient(ellipse at 50% 20%, #3a4a3a 0%, #121812 55%, #050805 100%)"
          : "linear-gradient(180deg, #8fa3b8 0%, #b8c4cf 18%, #3d5a2a 18.5%, #4f7a32 30%, transparent 30%), repeating-linear-gradient(90deg, #4c8a2e 0px, #4c8a2e 120px, #5a9a38 120px, #5a9a38 240px)",
      }}
    >
      {!night && (
        <div
          className="absolute left-1/2 top-[38%] h-[46%] w-[12%] -translate-x-1/2"
          style={{ background: "#c9b48a", boxShadow: "0 0 0 2px #e8dcc0 inset" }}
        />
      )}
    </div>
  );
}

/** Whatever comes in with a motion stands where that ends. */
const STILL = `[data-still] *,[data-still] *::before,[data-still] *::after{animation-delay:0s!important;animation-duration:0s!important;animation-iteration-count:1!important}`;

const SOFT_EDGES = {
  maskImage: "linear-gradient(90deg, transparent, #000 5%, #000 95%, transparent), linear-gradient(#000 94%, transparent)",
  maskComposite: "intersect",
} as const;

/**
 * A look as a picture to choose it by: its score bar and one card, drawn from
 * the demo match with the parts that go on air, still. 1920x1080, wherever a
 * box of that size is (`ScaledFrame` makes it small, `scripts/overlay-shots.mjs
 * --looks` a file for the app).
 */
export function LookFrame({ look, colours = null }: { look: string; colours?: OwnColours | null }) {
  const { scoreBug: Bar, scorecard: Card } = resolveOverlayPackage(look).elements;
  const bar = galleryElementProps("scoreBug", { state: "live" });
  const card = galleryElementProps("scorecard", { state: "live", variant: "batting" });
  return (
    <div data-still="" className="fixed inset-0 overflow-hidden">
      <style href="overlay-still" precedence="default">
        {STILL}
      </style>
      <Backdrop night={false} />
      <OverlayPackageScope theme={look} colours={colours} state={bar.state}>
        <InfoTurnContext.Provider value={0}>
          {/* On air a card has the picture to itself: here it makes room for the bar, and its night ends softly. World Stage's reaches further by itself. */}
          <div className="fixed inset-0 origin-top" style={{ transform: "scale(0.8)", ...(look !== "world-event" && SOFT_EDGES) }}>
            <Card {...card} />
          </div>
          <Bar {...bar} sponsorLine={null} />
        </InfoTurnContext.Provider>
      </OverlayPackageScope>
    </div>
  );
}

function GalleryIndex() {
  return (
    <main className="min-h-screen bg-white p-8 font-sans text-[#11132c]">
      <h1 className="text-2xl font-semibold">Overlay gallery</h1>
      <p className="mt-1 max-w-3xl text-sm text-[#63667e]">
        Every element of every look from the demo match, at 1920×1080. Add{" "}
        <code>state</code> (pre, first, live, break, result),{" "}
        <code>data</code> (normal, long, alone, photos, bare),{" "}
        <code>variant</code>, <code>kind</code>, <code>layout</code> (bottom,
        top, compact), <code>colours</code> (0f4c81-ffb020) and{" "}
        <code>bg=night</code> to a link.
      </p>
      {PACKAGE_MANIFEST.map((pkg) => (
        <section key={pkg.id} className="mt-6">
          <h2 className="text-lg font-semibold">
            {pkg.label} <span className="font-normal text-[#63667e]">({pkg.id})</span>
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {["look", ...OVERLAY_ELEMENTS].map((el) => (
              <li key={el}>
                <Link
                  className="rounded border border-[#e2e4ee] px-2 py-1 hover:bg-[#e7e8fd]"
                  href={`/overlay/gallery?package=${pkg.id}&element=${el}`}
                >
                  {el}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

export interface OverlayGalleryProps {
  packageId: string;
  element: string | null;
  state?: string | null;
  data?: string | null;
  variant?: string | null;
  kind?: string | null;
  layout?: string | null;
  colours?: string | null;
  /** Which turn of the strip under the score: 0 (default), 1, 2 … */
  turn?: string | null;
  /** "1": it leaves the picture (as the stage lets it go). */
  gone?: string | null;
  bg?: string | null;
}

/** "0f4c81-ffb020": the producer's own two colours. */
export function galleryColoursOf(text?: string | null): OwnColours | null {
  const m = /^([0-9a-f]{6})-([0-9a-f]{6})$/i.exec(text ?? "");
  return m ? { primary: `#${m[1]}`, accent: `#${m[2]}` } : null;
}

export function OverlayGallery({
  packageId,
  element,
  state,
  data,
  variant,
  kind,
  layout,
  colours,
  turn,
  gone,
  bg,
}: OverlayGalleryProps) {
  if (element === "look") {
    return (
      <div className="fixed" style={{ width: 1920, height: 1080, transform: "scale(1)" }}>
        <LookFrame look={packageId} colours={galleryColoursOf(colours)} />
      </div>
    );
  }
  if (!element || !(OVERLAY_ELEMENTS as readonly string[]).includes(element)) {
    return <GalleryIndex />;
  }
  const id = element as OverlayElementId;
  const stateName = galleryStateOf(id, state);
  const props = galleryElementProps(id, {
    state: stateName,
    data: GALLERY_DATA.find((d) => d === data),
    variant,
    kind,
    layout,
  });
  return (
    <div
      data-gallery-element={id}
      data-layout={props.layout}
      className="fixed inset-0 overflow-hidden"
      style={{ width: 1920, height: 1080 }}
    >
      <Backdrop night={bg === "night"} />
      <OverlayPackageScope
        theme={packageId}
        colours={galleryColoursOf(colours)}
        state={props.state}
      >
        <InfoTurnContext.Provider value={Number(turn) || 0}>
          <OverlayElement id={id} present={gone !== "1"} props={props} />
        </InfoTurnContext.Provider>
      </OverlayPackageScope>
    </div>
  );
}
