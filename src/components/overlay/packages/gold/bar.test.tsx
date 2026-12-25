import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverlayElement } from "../element";
import { galleryElementProps } from "../gallery";
import { galleryMatch } from "../gallery-data";
import { OverlayPackageScope } from "../registry";
import { InfoTurnContext } from "../shared";

const { state: live, match } = galleryMatch("live", "normal");

/** What the bar says of a chase in an over with these balls, with one of the turns under the score. */
function said(this_over_balls: string, turn = 0, balls_per_over = 6) {
  const props = { ...galleryElementProps("scoreBug", { state: "live" }), state: { ...live, this_over_balls }, match: { ...match, balls_per_over } };
  const { container } = render(
    <InfoTurnContext.Provider value={turn}>
      <OverlayPackageScope theme="franchise-night" state={props.state}>
        <OverlayElement id="scoreBug" present props={props} />
      </OverlayPackageScope>
    </InfoTurnContext.Provider>,
  );
  return container.textContent!;
}

describe("the balls of the over", () => {
  it.each(["wd 1", "wd 1 2 1 4 W", "nb4 wd 1 lb4 b4", "wd nb6 wd 1 1 lb4 W 2 b1"])("%s: none is left out for what stands beside them", (balls) => {
    expect(said(balls)).toContain(balls.replaceAll(" ", ""));
  });

  it("the target gives way to a long over, and is said under the score then", () => {
    const target = `Target${live.target_runs}`;
    expect(said("1 1 2").replaceAll(" ", "")).toContain(target);
    expect([0, 1, 2, 3].map((turn) => said("1 1 2", turn, 8).replaceAll(" ", "").includes(target))).toContain(true);
  });
});
