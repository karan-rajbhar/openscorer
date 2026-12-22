/**
 * The dismissals a scorer can record and what each needs, apart from how
 * the wicket is asked for (`components/WicketDialog` on the site, a sheet in
 * the phone apps).
 */

export const ALL_DISMISSAL_TYPES = [
  {
    value: "bowled",
    label: "Bowled",
    needsFielder: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "caught",
    label: "Caught",
    needsFielder: true,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "lbw",
    label: "LBW",
    needsFielder: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "stumped",
    label: "Stumped",
    needsFielder: true,
    allowedOnWide: true,
    allowedOnNoBall: false,
  },
  {
    value: "run_out",
    label: "Run out",
    needsFielder: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
  },
  {
    value: "hit_wicket",
    label: "Hit wicket",
    needsFielder: false,
    allowedOnWide: true,
    allowedOnNoBall: false,
  },
  {
    value: "obstructing",
    label: "Obstructing the field",
    needsFielder: false,
    allowedOnWide: true,
    allowedOnNoBall: true,
  },
];

/**
 * Retirements (Law 25.4): recorded between deliveries, never as a ball, by
 * the retire action. Offered next to the dismissals, where scorers look for
 * them, but only for a plain wicket (not on an extra).
 */
export const RETIREMENT_TYPES = [
  { value: "retired_hurt", label: "Retired hurt" },
  { value: "retired_out", label: "Retired out" },
] as const;

export type RetirementType = (typeof RETIREMENT_TYPES)[number]["value"];

/** What a run out's completed runs were (the ball's extra type, if any). */
export type RunsKind = "bat" | "bye" | "leg_bye";

/**
 * Picked when the scorer does not know who took the catch, or the throw:
 * the wicket is recorded with no fielder ("caught b Jones") instead of
 * with a guess, or a made-up player. Edit ball can name them later.
 */
export const UNKNOWN_FIELDER = "unknown-fielder";

/** The fielder a pick stands for, as the ball stores it. */
export function fielderIdOf(picked: string): string | null {
  return !picked || picked === UNKNOWN_FIELDER ? null : picked;
}

/**
 * Why the wicket cannot be confirmed yet, in the words shown under the
 * button (null: it can).
 */
export function wicketMissing(
  dismissalType: string,
  fielderId: string,
): string | null {
  if (!dismissalType) return "Choose how the batter was out";
  const d = ALL_DISMISSAL_TYPES.find((x) => x.value === dismissalType);
  if (d?.needsFielder && !fielderId) {
    return dismissalType === "stumped"
      ? "Choose the keeper"
      : dismissalType === "caught"
        ? "Choose the catcher"
        : "Choose the fielder";
  }
  return null;
}

export function isRetirementType(
  v: string | null | undefined,
): v is RetirementType {
  return RETIREMENT_TYPES.some((r) => r.value === v);
}
