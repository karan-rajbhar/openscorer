import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALIKE, COLOUR_PAIRS, OWN_TWO, THE_LOOKS } from "~/lib/overlay/choices";
import { ColourPicker, LookPicker, PlacePicker } from "./look-pickers";
import { OVERLAY_THEMES } from "./overlay-themes";

/** A box as wide as a card on a phone, so that what is in it is drawn. */
class Sized {
  constructor(private cb: ResizeObserverCallback) {}
  observe() {
    this.cb([{ contentRect: { width: 288 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}

const onPick = vi.fn();
const LIONS = { id: "lions", name: "Riverside Lions", primary_color: "#7f1d1d", secondary_color: "#facc15" };
const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);

beforeEach(() => {
  onPick.mockReset();
  window.ResizeObserver = Sized as unknown as typeof ResizeObserver;
});

describe("the looks", () => {
  it("are all there, each drawn with its bar and a card, in the colours chosen", () => {
    const [first, second] = OVERLAY_THEMES;
    const { container } = render(<LookPicker value={first!.id} colours={COLOUR_PAIRS[0]!.colours} onPick={onPick} />);
    const looks = screen.getAllByRole("button");
    expect(looks).toHaveLength(OVERLAY_THEMES.length);
    OVERLAY_THEMES.forEach(({ id, label, description }, i) => {
      const look = within(looks[i]!);
      expect(look.getByText(label)).toBeInTheDocument();
      expect(look.getByText(description)).toBeInTheDocument();
      expect(looks[i]!.querySelector(`[data-package="${id}"]`)?.textContent).toMatch(/\d/);
    });
    // Nothing comes in with a motion, and nothing is read out of a picture.
    expect(container.querySelectorAll("[data-still]")).toHaveLength(OVERLAY_THEMES.length);
    expect(looks[0]!.querySelector("[data-still]")!.closest("[aria-hidden=true]")).not.toBeNull();
    expect(looks.map((l) => l.getAttribute("aria-pressed"))).toEqual(OVERLAY_THEMES.map((t) => String(t === first)));
    fireEvent.click(looks[1]!);
    expect(onPick).toHaveBeenCalledWith(second!.id, second!.label);
  });

  it("can only be looked at by who does not run the graphics", () => {
    render(<LookPicker value="" colours={null} onPick={onPick} disabled />);
    for (const look of screen.getAllByRole("button")) expect(look).toBeDisabled();
  });
});

describe("the colours", () => {
  const show = (value: Parameters<typeof ColourPicker>[0]["value"], teams = [LIONS, null]) =>
    render(<ColourPicker value={value} teams={teams} onPick={onPick} />);
  const inUse = () => screen.getByText("In use:").textContent;

  it("are the look's own, a team's of this match, or a ready pair", () => {
    show(null);
    expect(inUse()).toBe(`In use:${THE_LOOKS}`);
    expect(within(screen.getByRole("group", { name: "Colours" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      THE_LOOKS, "Riverside Lions", ...COLOUR_PAIRS.map((p) => p.name),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Riverside Lions" }));
    expect(onPick).toHaveBeenLastCalledWith({ primary: "#7f1d1d", accent: "#facc15" }, "Riverside Lions");
  });

  it("say which are in use, with their two dots", () => {
    show(COLOUR_PAIRS[2]!.colours);
    expect(inUse()).toBe(`In use:${COLOUR_PAIRS[2]!.name}`);
    expect(pressed()).toEqual([COLOUR_PAIRS[2]!.name]);
    const dots = screen.getByText("In use:").querySelectorAll("[style]");
    expect([...dots].map((d) => (d as HTMLElement).style.background)).toHaveLength(2);
  });

  it("are two of one's own once both codes are whole, and only then sent", () => {
    show(null);
    const [first, second] = [screen.getByLabelText("First colour"), screen.getByLabelText("Second colour")];
    const use = screen.getByRole("button", { name: "Use these two" });
    fireEvent.change(first, { target: { value: "12345" } });
    expect(use).toBeDisabled();
    expect(screen.getByText("A code looks like #0f4c81")).toBeInTheDocument();
    fireEvent.change(first, { target: { value: "123456" } });
    fireEvent.change(second, { target: { value: "#FEDCBA" } });
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(use);
    expect(onPick).toHaveBeenCalledWith({ primary: "#123456", accent: "#fedcba" }, OWN_TWO);
  });

  it("can come from the browser's own field, and say when two are too much alike", () => {
    show({ primary: "#123456", accent: "#fedcba" });
    expect(inUse()).toBe(`In use:${OWN_TWO}`);
    act(() => void fireEvent.change(screen.getByLabelText("Pick the second colour"), { target: { value: "#1b3d5f" } }));
    expect(screen.getByLabelText("Second colour")).toHaveValue("#1b3d5f");
    expect(screen.getByText(ALIKE)).toBeInTheDocument();
  });
});

it("the place of the score bar is one of three, each with a drawing", () => {
  render(<PlacePicker value="top" onPick={onPick} />);
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Bottom", "Top", "Corner"]);
  expect(pressed()).toEqual(["Top"]);
  fireEvent.click(screen.getByRole("button", { name: "Corner" }));
  expect(onPick).toHaveBeenCalledWith("compact", "Corner");
});
