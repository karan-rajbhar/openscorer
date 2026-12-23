import { describe, expect, it } from "vitest";
import { middleCrop, minZoomOf, movePhoto, wholeCrop, zoomPhoto } from "~/lib/photo-crop";
import { cropBox, mustDraw, staysClear } from "../../../mobile/src/photo/crop-box";

const PHOTO = { width: 1365, height: 2048 };

describe("the square the phone cuts out", () => {
  it("is whole pixels inside the picture, wherever it was moved", () => {
    let crop = middleCrop(PHOTO);
    for (const [zoom, x, y] of [[1, 0, 0], [1.37, 2, 2], [3.3, -2, -2], [4, 2, -2], [1.01, -0.013, 0.4]] as const) {
      crop = movePhoto(PHOTO, zoomPhoto(PHOTO, crop, zoom), { x, y });
      const box = cropBox(PHOTO, crop);
      expect(Object.values(box).every(Number.isInteger)).toBe(true);
      expect(box.width).toBe(box.height);
      expect(Math.min(box.originX, box.originY)).toBeGreaterThanOrEqual(0);
      expect(box.originX + box.width).toBeLessThanOrEqual(PHOTO.width);
      expect(box.originY + box.height).toBeLessThanOrEqual(PHOTO.height);
      expect(Math.abs(box.originX - crop.x)).toBeLessThanOrEqual(1);
    }
  });

  it("is never larger than the picture, nor nothing", () => {
    expect(cropBox({ width: 101, height: 77 }, { x: -3, y: 0.6, size: 77.4 })).toEqual({ originX: 0, originY: 0, width: 77, height: 77 });
    expect(cropBox({ width: 1, height: 1 }, { x: 0, y: 0, size: 0.2 })).toEqual({ originX: 0, originY: 0, width: 1, height: 1 });
  });
});

describe("what is drawn, and not only cut", () => {
  const LOGO = { width: 1200, height: 480, whole: true, clear: true };

  it("a wide logo shown whole: a cropper would lose its ends", () => {
    expect(mustDraw(LOGO, wholeCrop(LOGO))).toBe(true);
    expect(mustDraw(LOGO, zoomPhoto(LOGO, wholeCrop(LOGO), minZoomOf(LOGO)))).toBe(true);
    expect(mustDraw({ ...LOGO, clear: false }, wholeCrop(LOGO))).toBe(true);
    expect(mustDraw(LOGO, middleCrop(LOGO))).toBe(false);
    expect(mustDraw(LOGO, zoomPhoto(LOGO, middleCrop(LOGO), 2.4))).toBe(false);
  });

  it("a player's see-through picture, which goes on white", () => {
    const cutOut = { ...PHOTO, whole: false, clear: true };
    expect(mustDraw(cutOut, zoomPhoto(cutOut, middleCrop(cutOut), 3))).toBe(true);
    expect(mustDraw({ ...cutOut, clear: false }, middleCrop(cutOut))).toBe(false);
  });

  it("only a logo stays see-through", () => {
    expect(staysClear(LOGO)).toBe(true);
    expect(staysClear({ ...LOGO, clear: false })).toBe(false);
    expect(staysClear({ ...LOGO, whole: false })).toBe(false);
  });
});
