/** Charts on pearl. Wickets, fours and sixes keep their colours, whatever a producer has chosen. */
import type { ChartInk } from "../../parts";

export const chart: ChartInk = {
  side1: "var(--ws-chart1)",
  side2: "var(--ws-chart2)",
  wicket: "#d4142a",
  onWicket: "#ffffff",
  grid: "#c3cce0",
  text: "var(--ws-ink)",
  quiet: "var(--ws-ink3)",
  round: 3,
  four: "#0f56bf",
  six: "#c01583",
  run: "#7683aa",
  small: 25,
  large: 34,
};
