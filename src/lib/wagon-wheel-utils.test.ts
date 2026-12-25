import { describe, expect, it } from "vitest";
import { getSectorFromAngle, notDrawn, placeShots, SECTOR_ROWS, SECTORS } from "./wagon-wheel-utils";

describe("wagon wheel sectors (seen as on TV, from behind the bowler)", () => {
  it("puts straight shots at the bottom, down the picture from the batter", () => {
    expect(getSectorFromAngle(190).id).toBe("long_off");
    expect(getSectorFromAngle(170).id).toBe("long_on");
  });

  it("puts a right-hander's off side on the left, leg side on the right", () => {
    expect(getSectorFromAngle(240).id).toBe("cover");
    expect(getSectorFromAngle(280).id).toBe("point");
    expect(getSectorFromAngle(100).id).toBe("mid_wicket");
    expect(getSectorFromAngle(70).id).toBe("square_leg");
  });

  it("puts fine leg and third man behind the batter, at the top", () => {
    expect(getSectorFromAngle(350).id).toBe("third_man");
    expect(getSectorFromAngle(10).id).toBe("fine_leg");
  });

  it("lies the same way in two rows of four", () => {
    expect(SECTOR_ROWS.map((row) => row.map((s) => s.label))).toEqual([
      ["Point", "Third man", "Fine leg", "Square leg"],
      ["Cover", "Long off", "Long on", "Mid-wicket"],
    ]);
  });

  it("covers the whole field with 8 sectors and no gaps", () => {
    expect(SECTORS).toHaveLength(8);
    for (let a = 0; a < 360; a += 7.5) {
      expect(getSectorFromAngle(a)).toBeDefined();
    }
    for (const s of SECTORS) {
      expect(s.side).toBe(s.midAngle < 180 ? "leg" : "off");
    }
  });
});

describe("the shots on the field", () => {
  const ball = (shot_zone: string | null, runs_scored: number) => ({ shot_zone, runs_scored });

  it("each have a line inside their part, longer the more runs they brought", () => {
    const all = SECTORS.flatMap((s) => [1, 2, 3, 4, 6].map((runs) => ball(s.id, runs)));
    const shots = placeShots(all);
    expect(shots).toHaveLength(all.length);
    for (const s of shots) {
      expect(getSectorFromAngle(s.angle).id).toBe(s.shot_zone);
      expect(s.sector.id).toBe(s.shot_zone);
    }
    expect(shots.slice(0, 5).map((s) => s.distPercent)).toEqual([0.46, 0.62, 0.76, 0.92, 0.98]);
  });

  it("do not lie on each other in one part", () => {
    const angles = placeShots(Array.from({ length: 12 }, () => ball("cover", 4))).map((s) => s.angle);
    expect(new Set(angles).size).toBe(12);
  });

  it("are not guessed for a ball without a place: it is said how many are missing", () => {
    const balls = [ball("cover", 4), ball(null, 2), ball(null, 0)];
    expect(placeShots(balls).map((s) => s.runs_scored)).toEqual([4]);
    expect(notDrawn(balls)).toBe("1 scoring shot has no direction recorded and is not shown.");
    expect(notDrawn([...balls, ball(null, 1)])).toBe("2 scoring shots have no direction recorded and are not shown.");
    expect(notDrawn([ball("cover", 4), ball(null, 0)])).toBeNull();
  });
});
