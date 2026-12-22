import { describe, expect, it } from "vitest";
import {
  centrePhoto,
  dragPhoto,
  MAX_ZOOM,
  middleCrop,
  minZoomOf,
  movePhoto,
  wholeCrop,
  zoomOf,
  zoomPhoto,
} from "./photo-crop";

const TALL = { width: 600, height: 1000 };
const start = middleCrop(TALL);

describe("the square a player's photo shows", () => {
  it("starts as the largest one, from the middle", () => {
    expect(start).toEqual({ x: 0, y: 200, size: 600 });
    expect(middleCrop({ width: 900, height: 300 })).toEqual({
      x: 300,
      y: 0,
      size: 300,
    });
  });

  it("moves with the picture and stops at its edges", () => {
    // Down by a tenth of the frame: 60 px more of the top.
    expect(movePhoto(TALL, start, { x: 0, y: 0.1 })).toEqual({
      ...start,
      y: 140,
    });
    expect(movePhoto(TALL, start, { x: 1, y: 5 })).toEqual({ ...start, y: 0 });
    expect(movePhoto(TALL, start, { x: -1, y: -5 })).toEqual({
      ...start,
      y: 400,
    });
  });

  it("zooms about the point it is given, within limits", () => {
    const twice = zoomPhoto(TALL, start, 2);
    expect(twice).toEqual({ x: 150, y: 350, size: 300 });
    expect(zoomOf(TALL, twice)).toBe(2);
    expect(zoomPhoto(TALL, start, 2, { x: 0, y: 0 })).toEqual({
      x: 0,
      y: 200,
      size: 300,
    });
    expect(zoomOf(TALL, zoomPhoto(TALL, start, 99))).toBe(MAX_ZOOM);
    expect(zoomPhoto(TALL, twice, 0.2).size).toBe(600);
  });

  it("never leaves the picture when zooming out at an edge", () => {
    const corner = movePhoto(TALL, zoomPhoto(TALL, start, 3), { x: 9, y: 9 });
    expect(corner).toEqual({ x: 0, y: 0, size: 200 });
    expect(zoomPhoto(TALL, corner, 1)).toEqual({ x: 0, y: 0, size: 600 });
  });

  it("brings a tapped face to the middle", () => {
    const zoomed = zoomPhoto(TALL, start, 2);
    const tapped = centrePhoto(TALL, zoomed, { x: 0.25, y: 0.75 });
    expect(tapped).toEqual({ x: 75, y: 425, size: 300 });
  });
});

describe("a gesture", () => {
  it("with one finger moves the picture, and undoes itself on the way back", () => {
    const from = [{ x: 0.5, y: 0.5 }];
    expect(dragPhoto(TALL, start, from, [{ x: 0.5, y: 0.6 }]).y).toBe(140);
    // Far past the edge, then back to where it began.
    expect(dragPhoto(TALL, start, from, [{ x: 0.5, y: 3 }]).y).toBe(0);
    expect(dragPhoto(TALL, start, from, from)).toEqual(start);
  });

  it("with two fingers zooms between them and follows them", () => {
    const from = [
      { x: 0.4, y: 0.5 },
      { x: 0.6, y: 0.5 },
    ];
    const apart = [
      { x: 0.3, y: 0.5 },
      { x: 0.7, y: 0.5 },
    ];
    const zoomed = dragPhoto(TALL, start, from, apart);
    expect(zoomed.size).toBeCloseTo(300);
    expect(zoomed.x).toBeCloseTo(150);
    expect(zoomed.y).toBeCloseTo(350);
    const moved = apart.map((p) => ({ ...p, x: p.x + 0.1 }));
    expect(dragPhoto(TALL, start, from, moved).x).toBeCloseTo(120);
  });
});

describe("a team's logo, which may be shown whole", () => {
  const WIDE = { width: 400, height: 300, whole: true };

  it("starts from edge to edge, the empty part shared above and below", () => {
    expect(wholeCrop(WIDE)).toEqual({ x: 0, y: -50, size: 400 });
  });

  it("zooms out until its corners are inside the circle, and no further", () => {
    expect(minZoomOf(WIDE)).toBeCloseTo(0.6);
    const out = zoomPhoto(WIDE, middleCrop(WIDE), 0.1);
    expect(out.size).toBeCloseTo(500);
    // Kept in the middle, all of it inside the square.
    expect(out.x).toBeCloseTo(-50);
    expect(out.y).toBeCloseTo(-100);
    // A player's photo always fills the square.
    expect(minZoomOf(TALL)).toBe(1);
    expect(zoomPhoto(TALL, start, 0.1)).toEqual(start);
  });

  it("moves about inside the square, never out of it", () => {
    const out = zoomPhoto(WIDE, middleCrop(WIDE), 0.6);
    const right = movePhoto(WIDE, out, { x: 5, y: 0 });
    expect(right.x).toBeCloseTo(-100);
    expect(right.x + right.size).toBeCloseTo(400);
    expect(movePhoto(WIDE, out, { x: -5, y: 0 }).x).toBeCloseTo(0);
  });
});
