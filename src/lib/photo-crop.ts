/**
 * Which square of a picture a player's photo shows, and how moving and
 * zooming change it. The square is what is saved; the circle most of the
 * app shows, and the taller frame of an auction, are cut from it.
 */

export interface Size {
  width: number;
  height: number;
}

/** A square of the picture, in the picture's own pixels. */
export interface Crop {
  x: number;
  y: number;
  size: number;
}

export interface Point {
  x: number;
  y: number;
}

export const MAX_ZOOM = 4;

/** Fewer pixels than this look soft in an auction's large frame. */
export const SHARP_PX = 256;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const shortSide = (image: Size) => Math.min(image.width, image.height);

/** The square kept inside the picture: a photo never has an empty edge. */
function within(image: Size, crop: Crop): Crop {
  return {
    size: crop.size,
    x: clamp(crop.x, 0, image.width - crop.size),
    y: clamp(crop.y, 0, image.height - crop.size),
  };
}

/** Where positioning starts: the largest square, from the middle. */
export function middleCrop(image: Size): Crop {
  const size = shortSide(image);
  return {
    size,
    x: (image.width - size) / 2,
    y: (image.height - size) / 2,
  };
}

/** 1 when the square is as large as the picture allows. */
export function zoomOf(image: Size, crop: Crop): number {
  return shortSide(image) / crop.size;
}

/** The picture moved under the frame by a share of the frame's side. */
export function movePhoto(image: Size, crop: Crop, by: Point): Crop {
  return within(image, {
    ...crop,
    x: crop.x - by.x * crop.size,
    y: crop.y - by.y * crop.size,
  });
}

/**
 * The picture zoomed with one point of the frame (0 to 1 each way) staying
 * where it is: the middle, the pointer, or between two fingers.
 */
export function zoomPhoto(
  image: Size,
  crop: Crop,
  zoom: number,
  at: Point = { x: 0.5, y: 0.5 },
): Crop {
  const size = shortSide(image) / clamp(zoom, 1, MAX_ZOOM);
  return within(image, {
    size,
    x: crop.x + at.x * (crop.size - size),
    y: crop.y + at.y * (crop.size - size),
  });
}

/** The point of the frame that was tapped, brought to its middle. */
export function centrePhoto(image: Size, crop: Crop, at: Point): Crop {
  return movePhoto(image, crop, { x: 0.5 - at.x, y: 0.5 - at.y });
}

const middle = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});

const spread = (points: Point[]): number =>
  points.length < 2
    ? 0
    : Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y);

/**
 * One or two fingers moved from `from` to `to` (points of the frame) since
 * the square was `start`. Always worked out from the start of the gesture,
 * so the picture comes back with a finger that went past its edge.
 */
export function dragPhoto(
  image: Size,
  start: Crop,
  from: Point[],
  to: Point[],
): Crop {
  const a = middle(from);
  const b = middle(to);
  const apart = spread(from);
  const zoomed =
    apart > 0
      ? zoomPhoto(image, start, zoomOf(image, start) * (spread(to) / apart), a)
      : start;
  return movePhoto(image, zoomed, { x: b.x - a.x, y: b.y - a.y });
}
