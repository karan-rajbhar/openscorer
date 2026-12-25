// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { LiveMatchState } from "../../types";
import { galleryMatch } from "../gallery-data";
import { lastOutOf } from "./facts";
import { useCrease } from "./use-crease";

const { state, match } = galleryMatch("live", "normal");

function Rows({ at }: { at: LiveMatchState }) {
  const rows = useCrease(at, match);
  return <p>{rows.map((b) => (b ? `${b.name}${b.striker ? "*" : ""}` : "nobody")).join(" | ")}</p>;
}

/** The two change ends. */
const swapped = (s: LiveMatchState): LiveMatchState => ({
  ...s,
  striker_id: s.non_striker_id,
  striker_name: s.non_striker_name,
  non_striker_id: s.striker_id,
  non_striker_name: s.striker_name,
});

describe("the batters' rows", () => {
  it("stay where they are after a single: only the mark moves", () => {
    const { container, rerender } = render(<Rows at={state} />);
    expect(container.textContent).toBe("Ravi Iyer* | Ben Carter");
    rerender(<Rows at={swapped(state)} />);
    expect(container.textContent).toBe("Ravi Iyer | Ben Carter*");
  });

  it("give a new batter the row of whoever left", () => {
    const { container, rerender } = render(<Rows at={state} />);
    const gone = { ...state, striker_id: null, striker_name: null };
    rerender(<Rows at={gone} />);
    expect(container.textContent).toBe("nobody | Ben Carter");
    rerender(<Rows at={{ ...gone, striker_id: "new", striker_name: "Omar Siddiqui" }} />);
    expect(container.textContent).toBe("Omar Siddiqui* | Ben Carter");
  });

  it("are one where the last batter bats on alone", () => {
    const { container } = render(<Rows at={galleryMatch("live", "alone").state} />);
    expect(container.textContent).toBe("Ravi Iyer* | nobody");
  });

  it("come as they are from a row without ids", () => {
    const { container } = render(<Rows at={{ ...state, striker_id: null, non_striker_id: null }} />);
    expect(container.textContent).toBe("Ravi Iyer* | Ben Carter");
  });
});

describe("who was out last", () => {
  const w = state.last_wicket!;
  const out = (type: string, fielder: string | null, bowler: string | null = "Faisal Khan") =>
    lastOutOf({
      ...state,
      last_wicket: { ...w, dismissal_type: type, bowler_name: bowler },
      last_ball_is_wicket: fielder !== null,
      last_ball_dismissed_player: w.name,
      last_ball_fielder: fielder,
    })?.how;

  it("says how, with the fielder while the ball still names them", () => {
    expect(out("caught", "Ryan Moss")).toBe("c Moss b Khan");
    expect(out("caught", "Faisal Khan")).toBe("c & b Khan");
    expect(out("caught", null)).toBe("caught b Khan");
    expect(out("run_out", "Kabir Shah", null)).toBe("run out (Shah)");
    expect(out("lbw", null)).toBe("lbw b Khan");
  });

  it("says when, and is nobody before the first wicket", () => {
    expect(lastOutOf(state)).toMatchObject({ name: w.name, runs: w.runs, balls: w.balls, score: `${w.score}/${w.wicket_number}` });
    expect(lastOutOf({ ...state, last_wicket: null })).toBeNull();
  });
});
