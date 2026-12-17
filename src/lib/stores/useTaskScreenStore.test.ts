import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useTaskScreen, useTaskScreenStore } from "./useTaskScreenStore";

const held = () => useTaskScreenStore.getState().held;

describe("useTaskScreen", () => {
  afterEach(() => useTaskScreenStore.setState({ held: 0 }));

  it("holds the screen as a task while active, and lets go after", () => {
    const { rerender, unmount } = renderHook(({ on }) => useTaskScreen(on), {
      initialProps: { on: false },
    });
    expect(held()).toBe(0);
    rerender({ on: true });
    expect(held()).toBe(1);
    rerender({ on: false });
    expect(held()).toBe(0);
    rerender({ on: true });
    unmount();
    expect(held()).toBe(0);
  });

  it("stays a task while any screen holds it", () => {
    const a = renderHook(() => useTaskScreen(true));
    const b = renderHook(() => useTaskScreen(true));
    expect(held()).toBe(2);
    a.unmount();
    expect(held()).toBe(1);
    b.unmount();
    expect(held()).toBe(0);
  });
});
