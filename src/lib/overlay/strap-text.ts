/**
 * What each lower third says, from the live score. One with nothing to say
 * cannot be shown: the control room and the app grey it out by the same
 * table. No web parts here: `strap-views.tsx` draws it.
 */

import type {
  ActiveLowerThirdStrap,
  LiveMatchState,
  LowerThirdStrapType,
} from "~/components/overlay/types";
import { formatDismissalType } from "~/lib/cricket";
import { winPredictorFromLive } from "~/lib/win-predictor";

/** "12.3" from a ball count. */
export function oversText(
  balls: number | null | undefined,
  ballsPerOver = 6,
): string {
  const b = Math.max(0, balls ?? 0);
  return `${Math.floor(b / ballsPerOver)}.${b % ballsPerOver}`;
}

/** "18.4 overs", "20 overs", "1 over", from the number as it is written. */
export const oversSaid = (overs: string | number): string => `${overs} ${String(overs) === "1" ? "over" : "overs"}`;

/** The same from a ball count. */
export const oversWords = (balls: number | null | undefined, ballsPerOver = 6): string =>
  oversSaid(oversText(balls, ballsPerOver).replace(/\.0$/, ""));

/** Strike rate to one decimal, or null before a ball is faced. */
export function strikeRateText(
  runs: number | null | undefined,
  balls: number | null | undefined,
): string | null {
  return balls && balls > 0 ? (((runs ?? 0) * 100) / balls).toFixed(1) : null;
}

/** Economy (runs an over of `ballsPerOver`) to two decimals, or null before a ball is bowled. */
export function economyText(
  runs: number | null | undefined,
  balls: number | null | undefined,
  ballsPerOver = 6,
): string | null {
  return balls && balls > 0
    ? (((runs ?? 0) * ballsPerOver) / balls).toFixed(2)
    : null;
}

export interface StrapText {
  badge: string;
  title: string;
  subtitle: string;
  detail: string;
}

const join = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(" · ");
/** "1 ball", "28 balls". */
export const ballsText = (n: number | null | undefined) =>
  `${n ?? 0} ${n === 1 ? "ball" : "balls"}`;

/** Each strap type's text from the live score; null when it has no data. */
const STRAP_DEFAULTS: Partial<
  Record<
    LowerThirdStrapType,
    (state: LiveMatchState, ballsPerOver: number) => StrapText | null
  >
> = {
  batsman: (s) =>
    s.striker_name
      ? {
          badge: "Batting",
          title: s.striker_name,
          subtitle: `${s.striker_runs ?? 0} off ${ballsText(s.striker_balls)}`,
          detail: join(
            s.striker_fours !== undefined &&
              s.striker_fours !== null &&
              `4s ${s.striker_fours}`,
            s.striker_sixes !== undefined &&
              s.striker_sixes !== null &&
              `6s ${s.striker_sixes}`,
            strikeRateText(s.striker_runs, s.striker_balls) &&
              `SR ${strikeRateText(s.striker_runs, s.striker_balls)}`,
          ),
        }
      : null,
  bowler: (s, bpo) =>
    s.current_bowler_name
      ? {
          badge: "Bowling",
          title: s.current_bowler_name,
          subtitle: `${s.bowler_wickets ?? 0}-${s.bowler_runs ?? 0} off ${oversWords(s.bowler_balls, bpo)}`,
          detail: join(
            s.bowler_maidens !== undefined &&
              s.bowler_maidens !== null &&
              `Maidens ${s.bowler_maidens}`,
            economyText(s.bowler_runs, s.bowler_balls, bpo) &&
              `Econ ${economyText(s.bowler_runs, s.bowler_balls, bpo)}`,
          ),
        }
      : null,
  partnership: (s) =>
    s.partnership_runs !== null && s.striker_name && s.non_striker_name
      ? {
          badge: "Partnership",
          title: `${s.partnership_runs} off ${ballsText(s.partnership_balls)}`,
          subtitle: `${s.striker_name} and ${s.non_striker_name}`,
          detail: "",
        }
      : null,
  target: (s) =>
    s.target_runs !== null && s.runs_needed !== null
      ? {
          badge: "Chase",
          // No overs limit (a Test's last innings): only the runs.
          title: `Need ${s.runs_needed} ${s.balls_remaining === null ? "to win" : `from ${ballsText(s.balls_remaining)}`}`,
          subtitle: `Target ${s.target_runs}`,
          detail: join(
            s.required_run_rate !== null &&
              `RRR ${s.required_run_rate.toFixed(2)}`,
            s.current_run_rate !== null &&
              `CRR ${s.current_run_rate.toFixed(2)}`,
          ),
        }
      : null,
  powerplay: (s) =>
    s.powerplay
      ? {
          badge: "Powerplay",
          title: "Fielding restrictions",
          subtitle: `Overs 1 to ${s.powerplay.end_over}`,
          detail: "",
        }
      : null,
  last_wicket: (s) => {
    const w = s.last_wicket;
    if (!w?.name) return null;
    return {
      badge: "Last wicket",
      title: w.name,
      subtitle: `${w.runs} off ${ballsText(w.balls)}`,
      detail: join(
        w.dismissal_type && formatDismissalType(w.dismissal_type),
        w.bowler_name && `b ${w.bowler_name}`,
        `${w.score}-${w.wicket_number}`,
      ),
    };
  },
  win_predictor: (s, bpo) => {
    const est = winPredictorFromLive(s, { ballsPerOver: bpo });
    if (!est) return null;
    if (est.kind === "projection") {
      return {
        badge: "Projected score",
        title: `${est.low} to ${est.high}`,
        subtitle: `${s.batting_team_name ?? "Batting side"} at this rate and wickets`,
        detail: "Estimate",
      };
    }
    return {
      badge: "Win predictor",
      title: `${s.batting_team_short_name ?? s.batting_team_name ?? "Batting"} ${est.battingPct}% · ${s.bowling_team_short_name ?? s.bowling_team_name ?? "Bowling"} ${est.bowlingPct}%`,
      subtitle: `Need ${est.runsNeeded} from ${ballsText(est.ballsLeft)}`,
      detail: "Estimate",
    };
  },
  commentary: (s) =>
    s.last_ball_commentary
      ? {
          badge: "Commentary",
          title: s.last_ball_commentary,
          subtitle: "",
          detail: "",
        }
      : null,
  drinks: (s) => ({
    badge: "Drinks",
    title: "Drinks break",
    subtitle:
      s.total_runs !== null
        ? `${s.batting_team_short_name ?? s.batting_team_name ?? ""} ${s.total_runs}-${s.total_wickets ?? 0}`.trim()
        : "",
    detail: "",
  }),
  timeout: () => ({
    badge: "Timeout",
    title: "Strategic timeout",
    subtitle: "Play resumes shortly",
    detail: "",
  }),
  rain_delay: () => ({
    badge: "Weather",
    title: "Rain stopped play",
    subtitle: "Play resumes when it is fit",
    detail: "",
  }),
  innings_break: (s) => ({
    badge: "Innings break",
    title: "Innings break",
    subtitle:
      s.target_runs !== null
        ? `Target ${s.target_runs}`
        : s.innings_completed && s.total_runs !== null
          ? `Target ${s.total_runs + 1}`
          : "",
    detail: "",
  }),
};

/** Whether a strap type has what it needs to show (custom text always does). */
export function strapAvailable(
  type: LowerThirdStrapType,
  state: LiveMatchState,
): boolean {
  if (type === "none") return false;
  const make = STRAP_DEFAULTS[type];
  return make ? make(state, 6) !== null : true;
}

/**
 * The strap's text: what the producer set, else its type's default (overs
 * and rates in the match's `ballsPerOver`).
 */
export function strapText(
  strap: ActiveLowerThirdStrap,
  state: LiveMatchState,
  ballsPerOver = 6,
): StrapText | null {
  if (strap.type === "custom" || strap.type === "message") {
    return {
      badge: strap.badge ?? "",
      title: strap.title || strap.customText || "",
      subtitle: strap.subtitle || (strap.title ? (strap.customText ?? "") : ""),
      detail: strap.detail ?? "",
    };
  }
  const defaults = STRAP_DEFAULTS[strap.type]?.(state, ballsPerOver) ?? null;
  if (!defaults && !strap.title) return null;
  return {
    badge: strap.badge ?? defaults?.badge ?? "",
    title: strap.title || defaults?.title || "",
    subtitle: strap.subtitle || defaults?.subtitle || "",
    detail: strap.detail || defaults?.detail || "",
  };
}
