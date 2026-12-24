import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PointsTableShare } from "./points-table-share";

const drawn: string[] = [];
/** Takes whatever is drawn on it and keeps the words. */
const paper: object = new Proxy(
  {},
  {
    get: (_, what) =>
      what === "measureText"
        ? () => ({ width: 10 })
        : (first: unknown) => {
            if (what === "fillText") drawn.push(String(first));
            return paper;
          },
    set: () => true,
  },
);

vi.mock("~/lib/canvas", async (original) => ({
  ...(await original<typeof import("~/lib/canvas")>()),
  generateQRImage: async () => null,
  createCanvas: () => ({
    canvas: { toDataURL: () => "data:image/png;base64,AA" },
    ctx: paper,
  }),
}));

it("signs the picture of the table with our own name", async () => {
  render(
    <PointsTableShare
      tournamentName="Summer Cup"
      tournamentId="t1"
      format="League"
      standings={[
        { pos: 1, teamName: "Riverside", shortName: "RIV", p: 2, w: 2, l: 0, t: 0, pts: 4, nrr: "+1.20" },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share table" }));
  await screen.findByRole("img");
  expect(drawn).toContain("Riverside");
  expect(drawn).toContain("OpenScorer");
  expect(drawn.join("").replace(/\s/g, "")).not.toMatch(/cricscore/i);
});
