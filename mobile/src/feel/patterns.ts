/**
 * What each thing feels like in the hand. A scorer watches the game, not the
 * phone, so results are told apart by touch: runs are counted, a four rolls
 * to the rope, a six goes up and lands, a wicket cracks.
 *
 * Times in milliseconds; strength and sharpness from 0 to 1. A ball's feel is
 * over before the next tap can come (`MOST_MS`); only the rare moments (a
 * fifty, a result) last longer.
 */
interface Tap {
  time: number;
  amplitude: number;
  frequency: number;
}

/** `react-native-pulsar`'s own shape, said here so tests need no phone code. */
export interface Pattern {
  discretePattern: Tap[];
  continuousPattern: Record<"amplitude" | "frequency", { time: number; value: number }[]>;
}

const tap = (time: number, amplitude: number, frequency: number): Tap => ({ time, amplitude, frequency });
const taps = (...discretePattern: Tap[]): Pattern => ({
  discretePattern,
  continuousPattern: { amplitude: [], frequency: [] },
});

const PRESS = taps(tap(0, 0.6, 0.5));
const TICK = taps(tap(0, 0.35, 0.6));

export const PATTERNS = {
  /** Something opened: the faintest of all, as it is felt all day. */
  tap: taps(tap(0, 0.35, 0.25)),
  /** A button that does something. */
  press: PRESS,
  /** Pulled far enough to read again. */
  pull: taps(tap(0, 0.5, 0.35)),
  /** Something chosen, a tab changed. */
  tick: TICK,
  // Android has its own for these three (`./system`); an iPhone does not tell them apart.
  /** A key that asks more first: 5+, Out. */
  key: TICK,
  /** Along a chart, over by over. */
  scrub: TICK,
  /** Pressed and held. */
  held: PRESS,
  on: taps(tap(0, 0.35, 0.4), tap(70, 0.6, 0.8)),
  off: taps(tap(0, 0.5, 0.6), tap(70, 0.3, 0.2)),

  /** Dull, where a run is crisp. */
  dot: taps(tap(0, 0.7, 0.15)),
  one: taps(tap(0, 0.75, 0.7)),
  two: taps(tap(0, 0.75, 0.7), tap(95, 0.75, 0.7)),
  three: taps(tap(0, 0.75, 0.7), tap(95, 0.75, 0.7), tap(190, 0.75, 0.7)),
  /** Five and more: a burst nobody needs to count. */
  many: taps(tap(0, 0.7, 0.7), tap(60, 0.7, 0.7), tap(120, 0.7, 0.7), tap(210, 1, 0.7)),
  /** Along the ground, quicker and quicker, into the rope. */
  four: taps(tap(0, 0.35, 0.3), tap(75, 0.45, 0.4), tap(135, 0.6, 0.5), tap(185, 0.75, 0.6), tap(260, 1, 0.8)),
  /** Up, a wait, and down. */
  six: {
    discretePattern: [tap(0, 0.8, 0.9), tap(330, 1, 0.2), tap(400, 0.45, 0.15)],
    continuousPattern: {
      amplitude: [{ time: 0, value: 0.15 }, { time: 190, value: 0.65 }, { time: 230, value: 0 }],
      frequency: [{ time: 0, value: 0.2 }, { time: 230, value: 0.9 }],
    },
  },
  /** The crack, and the bails. */
  wicket: taps(tap(0, 1, 1), tap(85, 0.55, 0.9), tap(140, 0.4, 0.8), tap(280, 1, 0.1)),
  undo: taps(tap(0, 0.6, 0.6), tap(90, 0.35, 0.2)),
  /** From one end to the other. */
  swap: taps(tap(0, 0.5, 0.15), tap(80, 0.5, 0.9)),

  over: taps(tap(0, 0.45, 0.3), tap(120, 0.45, 0.3), tap(240, 0.8, 0.5)),
  innings: taps(tap(0, 0.7, 0.3), tap(180, 0.7, 0.3), tap(360, 1, 0.3)),
  fifty: taps(tap(0, 0.5, 0.4), tap(90, 0.65, 0.5), tap(180, 0.8, 0.6), tap(330, 1, 0.8), tap(450, 1, 0.8)),
  hundred: {
    discretePattern: [tap(420, 1, 0.8), tap(540, 1, 0.8), tap(660, 1, 0.8), tap(860, 1, 0.4)],
    continuousPattern: {
      amplitude: [{ time: 0, value: 0.1 }, { time: 380, value: 0.8 }, { time: 420, value: 0 }],
      frequency: [{ time: 0, value: 0.2 }, { time: 420, value: 0.9 }],
    },
  },
  result: {
    discretePattern: [tap(0, 0.8, 0.5), tap(140, 0.8, 0.5), tap(280, 1, 0.7), tap(620, 1, 0.3)],
    continuousPattern: {
      amplitude: [{ time: 280, value: 0.2 }, { time: 600, value: 0.7 }, { time: 860, value: 0 }],
      frequency: [{ time: 280, value: 0.3 }, { time: 860, value: 0.7 }],
    },
  },

  /** Balls kept on the phone have reached the server. */
  sent: taps(tap(0, 0.45, 0.3), tap(110, 0.65, 0.6)),
  /** Refused, or did not work. */
  refused: taps(tap(0, 0.9, 0.9), tap(110, 0.9, 0.9)),

  // The player auction: in the hall nobody looks at their phone.
  /** Somebody went past one's own bid. */
  outbid: taps(tap(0, 1, 1), tap(80, 1, 1), tap(160, 1, 1)),
  /** Somebody one has marked is up: a rising pair, twice. */
  wanted: taps(tap(0, 0.5, 0.4), tap(70, 0.75, 0.7), tap(320, 0.5, 0.4), tap(390, 0.75, 0.7)),
  won: taps(tap(0, 0.6, 0.5), tap(110, 0.8, 0.6), tap(220, 1, 0.8), tap(400, 1, 0.8), tap(580, 1, 0.8)),
  /** The hammer, and its echo. */
  sold: taps(tap(0, 1, 0.5), tap(130, 0.6, 0.2), tap(240, 0.4, 0.1)),
} satisfies Record<string, Pattern>;

export type Feel = keyof typeof PATTERNS;

/** A ball's own feels, which must not run into the next tap. */
export const BALL_FEELS = ["dot", "one", "two", "three", "many", "four", "six", "wicket", "undo", "swap"] as const satisfies readonly Feel[];
export const MOST_MS = 420;

/** What the match, or the auction, did. All else only answers a finger, and on Android the phone does that itself. */
export const RESULT_FEELS = [...BALL_FEELS, "over", "innings", "fifty", "hundred", "result", "outbid", "wanted", "won", "sold"] as const satisfies readonly Feel[];

/** The faintest tap still felt on Android, and where its strong one starts. */
const FELT = 0.35;
const STRONG = { from: 0.9, frequency: 0.8 };
const STEP_MS = 55;

/**
 * The same on Android, where a tap is one of three: very light, light and one
 * strong click, chosen by sharpness. Heavy taps are made sharp enough to be
 * the click. A smooth part would be mixed with the taps in coarse steps, and
 * a six lost its landing: it becomes a run of taps along the same line.
 */
export function forAndroid({ discretePattern, continuousPattern }: Pattern): Pattern {
  const { amplitude, frequency } = continuousPattern;
  const run: Tap[] = [];
  const start = amplitude[0]?.time ?? 0;
  const end = amplitude.at(-1)?.time ?? 0;
  for (let time = start; time <= end; time += STEP_MS) {
    const strength = valueAt(amplitude, time);
    const clear = discretePattern.every((p) => Math.abs(p.time - time) >= STEP_MS);
    if (clear && strength >= 0.2) run.push(tap(time, strength, valueAt(frequency, time)));
  }
  return taps(
    ...[...discretePattern, ...run]
      .sort((a, b) => a.time - b.time)
      .map((p) => tap(p.time, Math.max(FELT, p.amplitude), p.amplitude >= STRONG.from ? Math.max(STRONG.frequency, p.frequency) : p.frequency)),
  );
}

function valueAt(line: { time: number; value: number }[], time: number): number {
  const next = line.findIndex((p) => p.time >= time);
  const b = line[next];
  const a = line[next - 1] ?? b;
  if (!a || !b) return line.at(-1)?.value ?? 0;
  return a === b ? b.value : a.value + ((b.value - a.value) * (time - a.time)) / (b.time - a.time);
}

/** When a pattern is over, from its start. */
export function lengthOf(feel: Feel): number {
  const { discretePattern, continuousPattern }: Pattern = PATTERNS[feel];
  return Math.max(0, ...discretePattern.map((p) => p.time), ...continuousPattern.amplitude.map((p) => p.time));
}

/** A ball somebody else scored, from the match's log: only what is worth looking up for. */
export function feelOfBall(b: { runs_scored?: number | null; extras?: number | null; is_wicket?: boolean | null }): Feel | null {
  const feel = b.is_wicket ? "wicket" : feelOfRuns((b.runs_scored ?? 0) + (b.extras ?? 0));
  return feel === "four" || feel === "six" || feel === "wicket" ? feel : null;
}

/** What a run key feels like. */
export function feelOfRuns(runs: number): Feel {
  if (runs === 4) return "four";
  if (runs === 6) return "six";
  return (["dot", "one", "two", "three"] as const)[runs] ?? "many";
}
