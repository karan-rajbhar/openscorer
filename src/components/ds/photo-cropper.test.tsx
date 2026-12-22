import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { middleCrop, type Crop } from "~/lib/photo-crop";
import { PhotoCropper, PhotoPreviews } from "./photo-cropper";

const IMAGE = { url: "blob:tall", width: 600, height: 1000 };
let now: Crop;

function Harness() {
  const [crop, setCrop] = useState(() => middleCrop(IMAGE));
  return (
    <PhotoCropper
      image={IMAGE}
      crop={crop}
      onChange={(next) => {
        now = next;
        setCrop(next);
      }}
    />
  );
}

/** The frame, 300 px a side on the screen. */
function frame() {
  const el = screen.getByRole("button", { name: /Photo position/ });
  el.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 300, height: 300 }) as DOMRect;
  return el;
}

const at = (pointerId: number, clientX: number, clientY: number) => ({
  pointerId,
  clientX,
  clientY,
  button: 0,
});

describe("PhotoCropper", () => {
  beforeEach(() => {
    // jsdom's PointerEvent drops the coordinates.
    window.PointerEvent = class extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    } as typeof PointerEvent;
  });

  it("moves with the finger", () => {
    render(<Harness />);
    const el = frame();
    fireEvent.pointerDown(el, at(1, 150, 150));
    fireEvent.pointerMove(el, at(1, 150, 180));
    fireEvent.pointerUp(el, at(1, 150, 180));
    expect(now).toEqual({ x: 0, y: 140, size: 600 });
    // Let go: moving on does nothing.
    fireEvent.pointerMove(el, at(1, 150, 20));
    expect(now.y).toBe(140);
  });

  it("zooms with two fingers, and goes on with the one that stays", () => {
    render(<Harness />);
    const el = frame();
    fireEvent.pointerDown(el, at(1, 120, 150));
    fireEvent.pointerDown(el, at(2, 180, 150));
    fireEvent.pointerMove(el, at(1, 90, 150));
    fireEvent.pointerMove(el, at(2, 210, 150));
    expect(now.size).toBeCloseTo(300);
    fireEvent.pointerUp(el, at(2, 210, 150));
    const { x, y } = now;
    fireEvent.pointerMove(el, at(1, 120, 150));
    expect(now.size).toBeCloseTo(300);
    expect(now.x).toBeCloseTo(x - 30);
    expect(now.y).toBeCloseTo(y);
  });

  it("centres what is tapped, so nobody has to drag", () => {
    render(<Harness />);
    const el = frame();
    fireEvent.pointerDown(el, at(1, 150, 90));
    fireEvent.pointerMove(el, at(1, 152, 91));
    fireEvent.pointerUp(el, at(1, 152, 90));
    expect(now.y).toBeCloseTo(80);
  });

  it("works from the keyboard", () => {
    render(<Harness />);
    const el = frame();
    fireEvent.keyDown(el, { key: "ArrowUp" });
    expect(now.y).toBeCloseTo(230);
    expect(screen.getByText("Moved up")).toBeInTheDocument();
    fireEvent.keyDown(el, { key: "+" });
    expect(now.size).toBeCloseTo(600 / 1.1);
    // Tab still leaves.
    expect(fireEvent.keyDown(el, { key: "Tab" })).toBe(true);
  });

  it("zooms with the wheel instead of scrolling the page", () => {
    render(<Harness />);
    const scrolled = fireEvent.wheel(frame(), {
      deltaY: -200,
      clientX: 150,
      clientY: 150,
    });
    expect(scrolled).toBe(false);
    expect(now.size).toBeLessThan(600);
  });

  it("warns only when too few pixels are left for a large screen", () => {
    render(<Harness />);
    expect(screen.queryByText(/look blurred/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Zoom"), { target: { value: "3" } });
    expect(screen.getByText(/look blurred/)).toBeInTheDocument();
  });

  it("shows a team's empty edge as it will be saved", () => {
    const wide = { url: "blob:x", width: 400, height: 300, whole: true };
    const crop = { x: 0, y: -50, size: 400 };
    const { container, rerender } = render(
      <PhotoPreviews image={{ ...wide, onWhite: true }} crop={crop} of="team" />,
    );
    expect(container.querySelectorAll(".bg-white")).toHaveLength(3);
    rerender(<PhotoPreviews image={wide} crop={crop} of="team" />);
    expect(container.querySelectorAll(".bg-white")).toHaveLength(0);
  });
});
