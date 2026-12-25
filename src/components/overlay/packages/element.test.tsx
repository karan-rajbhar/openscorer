import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Graphic } from "../graphics";
import {
  OnAir,
  OverlayElement,
  OverlayStageContext,
  type OverlayStageContextValue,
} from "./element";
import type { MotionSpec, OverlayElementId } from "./types";

const named = (name: string): MotionSpec => ({
  keyframes: [{ offset: 0, name } as Keyframe],
  durationMs: 300,
});
const MOTION = {
  enter: named("enter"),
  update: named("update"),
  exit: named("exit"),
};
const Words = ({ words }: { words?: string }) => <p>{words}</p>;

/** A look of two lower thirds and an event card that say what they are given. */
const LOOK = {
  elements: { chase: Words, message: Words, sting: Words },
  motion: { chase: MOTION, message: MOTION, sting: MOTION },
} as unknown as OverlayStageContextValue;

const onStage = (children: React.ReactNode) => (
  <OverlayStageContext.Provider value={LOOK}>
    {children}
  </OverlayStageContext.Provider>
);
const given = (words: string) => ({ words }) as never;

/** What the browser was asked to play, oldest first. */
let played: { name: string; onfinish: null | (() => void); stopped: boolean }[];
const names = () => played.map((p) => p.name);
/** The last one it was asked for ends. */
const ends = () => act(() => played.at(-1)!.onfinish!());

beforeEach(() => {
  played = [];
  HTMLElement.prototype.animate = function (keyframes) {
    const animation = {
      name: (keyframes as unknown as [{ name: string }])[0].name,
      onfinish: null,
      stopped: false,
      cancel() {
        animation.stopped = true;
      },
    };
    played.push(animation);
    return animation as unknown as Animation;
  };
});
afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

describe("an element", () => {
  const gone = vi.fn();
  beforeEach(() => gone.mockClear());
  const element = (words: string | null, motionKey?: string) =>
    onStage(
      <OverlayElement
        id="sting"
        present={words !== null}
        props={words === null ? undefined : given(words)}
        motionKey={motionKey}
        onGone={gone}
      />,
    );

  it("comes with its enter and is there until its exit has played", () => {
    const { container, rerender } = render(element("Six"));
    expect(container).toHaveTextContent("Six");
    expect(names()).toEqual(["enter"]);

    rerender(element(null));
    // It says what it said while it leaves.
    expect(container).toHaveTextContent("Six");
    expect(names()).toEqual(["enter", "exit"]);
    expect(gone).not.toHaveBeenCalled();

    ends();
    expect(container).toBeEmptyDOMElement();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("plays its update for another key, and is redrawn quietly for other words", () => {
    const { container, rerender } = render(element("138/5", "138/5"));
    rerender(element("138/5, a free hit", "138/5"));
    expect(container).toHaveTextContent("138/5, a free hit");
    expect(names()).toEqual(["enter"]);
    rerender(element("142/5", "142/5"));
    expect(container).toHaveTextContent("142/5");
    expect(names()).toEqual(["enter", "update"]);
  });

  it("plays only its enter as it comes, whatever was there before it", () => {
    const { rerender } = render(element(null));
    rerender(element("Four", "s1"));
    expect(names()).toEqual(["enter"]);
    rerender(element(null));
    ends();
    rerender(element("Six", "s2"));
    expect(names()).toEqual(["enter", "exit", "enter"]);
  });

  it("stays when it is wanted again while it is leaving", () => {
    const { container, rerender } = render(element("Six", "s1"));
    rerender(element(null));
    rerender(element("Six", "s1"));
    expect(names()).toEqual(["enter", "exit"]);
    expect(played[1]!.stopped).toBe(true);
    expect(container).toHaveTextContent("Six");
    expect(gone).not.toHaveBeenCalled();
  });

  it("comes and goes at once where nothing moves", () => {
    vi.useFakeTimers();
    try {
      delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
      const { container, rerender } = render(element("Six"));
      expect(container).toHaveTextContent("Six");
      rerender(element(null));
      act(() => vi.advanceTimersByTime(0));
      expect(container).toBeEmptyDOMElement();
      expect(gone).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a place that holds one graphic at a time", () => {
  const graphic = (key: string, element: OverlayElementId, words = key) =>
    ({ key, element, size: "third", props: given(words) }) as Graphic;
  const CHASE = graphic("chase", "chase");
  const NOTICE = graphic("notice", "message");
  const TOSS = graphic("toss", "message");

  const place = (now: Graphic | null, motionKey?: string) =>
    onStage(<OnAir graphic={now} motionKey={motionKey} />);

  it("lets what is there leave before the next one comes", () => {
    const { container, rerender } = render(place(CHASE));
    rerender(place(NOTICE));
    expect(container).toHaveTextContent(/^chase$/);
    expect(names()).toEqual(["enter", "exit"]);
    ends();
    expect(container).toHaveTextContent(/^notice$/);
    expect(names()).toEqual(["enter", "exit", "enter"]);
  });

  it("is empty when it was taken off, also while it was leaving", () => {
    const { container, rerender } = render(place(CHASE));
    rerender(place(NOTICE));
    rerender(place(null));
    // It leaves once.
    expect(names()).toEqual(["enter", "exit"]);
    ends();
    expect(container).toBeEmptyDOMElement();
    // And holds the next one again.
    rerender(place(TOSS));
    expect(container).toHaveTextContent(/^toss$/);
  });

  it("ends with the last of two that came quickly one after the other", () => {
    const { container, rerender } = render(place(CHASE));
    rerender(place(NOTICE));
    rerender(place(TOSS));
    expect(container).toHaveTextContent(/^chase$/);
    ends();
    expect(container).toHaveTextContent(/^toss$/);
    expect(names()).toEqual(["enter", "exit", "enter"]);
  });

  it("keeps what was leaving when it is wanted again, as it is now", () => {
    const { container, rerender } = render(place(CHASE));
    rerender(place(NOTICE));
    rerender(place(graphic("chase", "chase", "chase: 12 to win")));
    expect(played[1]!.stopped).toBe(true);
    expect(container).toHaveTextContent(/^chase: 12 to win$/);
    expect(names()).toEqual(["enter", "exit"]);
  });

  it("does not send the same graphic away for other words", () => {
    const { container, rerender } = render(place(NOTICE, "a"));
    rerender(place(graphic("notice", "message", "Lunch"), "b"));
    expect(container).toHaveTextContent(/^Lunch$/);
    expect(names()).toEqual(["enter", "update"]);
  });
});
