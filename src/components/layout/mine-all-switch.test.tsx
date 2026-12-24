import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MineAllList } from "./mine-all-list";
import { MineAllSwitch } from "./mine-all-switch";

/** Where it went, and when the page there has come. */
const went: string[] = [];
let arrive = () => {};
vi.mock("next/navigation", async () => {
  const { startTransition } = await import("react");
  return {
    useRouter: () => ({
      push: (href: string) => {
        went.push(href);
        startTransition(() => new Promise<void>((done) => (arrive = done)));
      },
    }),
  };
});

describe("MineAllSwitch", () => {
  it("marks the view shown", () => {
    render(
      <MineAllSwitch
        label="Club list"
        view="all"
        mine={{ label: "My clubs", href: "/clubs" }}
        all={{ label: "All clubs", href: "/clubs?view=all" }}
      />,
    );
    expect(screen.getByRole("link", { name: "All clubs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("MineAllList", () => {
  const flick = (fromX: number, toX: number) => {
    const club = screen.getByText("Lions CC");
    fireEvent.touchStart(club, { touches: [{ clientX: fromX, clientY: 200 }] });
    fireEvent.touchEnd(club, { changedTouches: [{ clientX: toX, clientY: 205 }] });
  };

  it("opens the other list with a finger, and shows that it is on its way", async () => {
    render(
      <MineAllList enabled view="mine" mine="/clubs" all="/clubs?view=all">
        <p>Lions CC</p>
      </MineAllList>,
    );
    const list = screen.getByText("Lions CC").parentElement!;
    // Nothing lies before the first one.
    flick(100, 300);
    expect(went).toEqual([]);
    flick(300, 100);
    expect(went).toEqual(["/clubs?view=all"]);
    expect(list).toHaveAttribute("aria-busy", "true");
    // A second one meanwhile asks for nothing.
    flick(300, 100);
    expect(went).toHaveLength(1);
    await act(async () => arrive());
    expect(list).not.toHaveAttribute("aria-busy");
  });
});
