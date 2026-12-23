import { describe, expect, it } from "vitest";
import { middleCrop, movePhoto, zoomPhoto } from "~/lib/photo-crop";
import { cropBox } from "../../../mobile/src/photo/crop-box";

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
