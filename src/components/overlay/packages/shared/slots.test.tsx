import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  BAR,
  CANVAS,
  CARD,
  CORNER,
  LOWER,
  SAFE,
  SAFE_WIDTH,
  scoreBugAnchor,
  thirdAnchor,
} from "./layout";
import { AvatarSlot, CrestSlot } from "./slots";

describe("CrestSlot", () => {
  it("shows the logo, and the monogram when there is none or it fails", () => {
    const { container, rerender } = render(
      <CrestSlot logo="https://x/logo.png" name="Riverside Rangers" code="RIV" imgClassName="logo" />,
    );
    const img = container.querySelector("img.logo")!;
    expect(img).not.toBeNull();
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("RR");
    // A new logo is tried again.
    rerender(<CrestSlot logo="https://x/new.png" name="Riverside Rangers" code="RIV" />);
    expect(container.querySelector("img")).not.toBeNull();
    rerender(<CrestSlot logo={null} name="Hawks" code="HAW" textStyle={{ color: "red" }} />);
    expect(container.textContent).toBe("HAW");
    expect(container.querySelector("[data-crest]")!.getAttribute("aria-hidden")).toBe("true");
    // A look's own shield in place of the letters.
    rerender(<CrestSlot logo={null} name="Hawks" code="HAW" fallback={<i>shield</i>} />);
    expect(container.textContent).toBe("shield");
  });
});

describe("AvatarSlot", () => {
  it("shows the photo, else initials or the fallback, never a broken image", () => {
    const { container, rerender } = render(<AvatarSlot url="https://x/p.png" name="Ravi Iyer" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("RI");
    // A photo changed during the match: the file the profile named before is deleted.
    rerender(<AvatarSlot url="https://x/new.jpg" name="Ravi Iyer" />);
    expect(container.querySelector("img")).toHaveAttribute("src", "https://x/new.jpg");
    rerender(<AvatarSlot url={null} name="Ravi Iyer" fallback={<i>silhouette</i>} />);
    expect(container.textContent).toBe("silhouette");
    rerender(
      <AvatarSlot url={null} name="Ravi Iyer">
        <b>gloss</b>
      </AvatarSlot>,
    );
    expect(container.textContent).toBe("RIgloss");
  });
});

describe("layout", () => {
  it("keeps everything off the edges, and lower thirds clear of the bar", () => {
    expect(SAFE_WIDTH).toBe(CANVAS.width - 2 * SAFE.x);
    expect(scoreBugAnchor("top")).toEqual({ top: SAFE.y, left: SAFE.x, width: SAFE_WIDTH });
    expect(scoreBugAnchor("bottom", 20)).toEqual({ bottom: SAFE.y + 20, left: SAFE.x, width: SAFE_WIDTH });
    expect(scoreBugAnchor("compact")).toEqual({ bottom: SAFE.y, left: SAFE.x });
    // Clear of what stands out over the bar too; with the bar at the top it is at the foot.
    expect(thirdAnchor("bottom").bottom).toBeGreaterThan(SAFE.y + BAR.height + BAR.out);
    expect(thirdAnchor("top")).toEqual({ left: SAFE.x, bottom: SAFE.y, maxWidth: SAFE_WIDTH });
    const beside = thirdAnchor("compact");
    expect(beside.left).toBe(SAFE.x + CORNER.width + CORNER.gap);
    expect(Number(beside.left) + Number(beside.maxWidth)).toBe(CANVAS.width - SAFE.x);
  });
  it("a card, and a lower third over the bar, have room on the canvas", () => {
    expect(CARD.width).toBeLessThanOrEqual(SAFE_WIDTH);
    expect(CARD.height).toBeLessThanOrEqual(CANVAS.height - 2 * SAFE.y);
    expect(Number(thirdAnchor("bottom").bottom) + LOWER.height).toBeLessThan(CANVAS.height / 2);
  });
});
