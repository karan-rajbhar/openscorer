type BallKind = "wicket" | "retired" | "four" | "six" | "extra" | "runs";

/**
 * What a "This over" label (`deliveryLabel` in ~/lib/cricket) stands for:
 * spoken text, the runs it adds and whether a wicket fell. A retirement
 * ("rh" / "ro") is not a ball.
 */
export function readBallLabel(ball: string): {
  kind: BallKind;
  spoken: string;
  runs: number;
  wicket: boolean;
} {
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  if (ball === "W") return { kind: "wicket", spoken: "Wicket", runs: 0, wicket: true };
  // A wicket and what else the ball brought ("W+3", "W+wd").
  if (ball.startsWith("W+")) {
    const rest = readBallLabel(ball.slice(2));
    return {
      kind: "wicket",
      spoken: `Wicket + ${rest.spoken.toLowerCase()}`,
      runs: rest.runs,
      wicket: true,
    };
  }
  if (ball === "rh")
    return { kind: "retired", spoken: "Retired hurt", runs: 0, wicket: false };
  if (ball === "ro")
    return { kind: "retired", spoken: "Retired out", runs: 0, wicket: true };
  const extra = /^(wd|nb)(?:\+(\d+)(b|lb)?)?$/.exec(ball);
  if (extra) {
    const more = Number(extra[2] ?? 0);
    const name = extra[1] === "wd" ? "Wide" : "No ball";
    const what =
      extra[3] === "b"
        ? plural(more, "bye", "byes")
        : extra[3] === "lb"
          ? plural(more, "leg bye", "leg byes")
          : plural(more, "run", "runs");
    return {
      kind: "extra",
      spoken: more ? `${name} + ${what}` : name,
      runs: 1 + more,
      wicket: false,
    };
  }
  const other = /^(b|lb|p|bon)(\d+)$/.exec(ball);
  if (other) {
    const n = Number(other[2]);
    const spoken =
      other[1] === "b"
        ? plural(n, "bye", "byes")
        : other[1] === "lb"
          ? plural(n, "leg bye", "leg byes")
          : `${plural(n, "run", "runs")} ${other[1] === "p" ? "penalty" : "bonus"}`;
    return { kind: "extra", spoken, runs: n, wicket: false };
  }
  const runs = ball === "•" ? 0 : Number(ball);
  if (!Number.isFinite(runs))
    return { kind: "runs", spoken: ball, runs: 0, wicket: false };
  return {
    kind: runs === 4 ? "four" : runs === 6 ? "six" : "runs",
    spoken:
      runs === 4
        ? "Four"
        : runs === 6
          ? "Six"
          : runs === 0
            ? "Dot ball"
            : plural(runs, "run", "runs"),
    runs,
    wicket: false,
  };
}
