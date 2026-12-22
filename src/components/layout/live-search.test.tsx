import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveSearch } from "./live-search";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const show = (props: Partial<React.ComponentProps<typeof LiveSearch>> = {}) =>
  render(
    <>
      <LiveSearch action="/teams" label="Search" placeholder="Search" {...props} />
      <a href="#result">A result</a>
    </>,
  );
const type = (value: string) =>
  fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
const pause = () => act(() => vi.advanceTimersByTime(500));

beforeEach(() => {
  vi.useFakeTimers();
  replace.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("LiveSearch", () => {
  it("searches once the typing pauses, without Enter", () => {
    show({ hidden: { view: "all" } });
    type("ri");
    type("riv & co");
    expect(replace).not.toHaveBeenCalled();
    pause();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/teams?view=all&search=riv+%26+co", {
      scroll: false,
    });
  });

  it("waits for enough letters, and drops the last search below that", () => {
    show({ minLength: 2 });
    type("r");
    pause();
    expect(replace).not.toHaveBeenCalled();
    type("ri");
    pause();
    expect(replace).toHaveBeenLastCalledWith("/teams?search=ri", { scroll: false });
    type("r");
    pause();
    expect(replace).toHaveBeenLastCalledWith("/teams", { scroll: false });
    type("");
    pause();
    expect(replace).toHaveBeenCalledTimes(2);
  });

  it("searches at once on Enter, and not twice", () => {
    show();
    type("riv");
    fireEvent.submit(screen.getByRole("search"));
    pause();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("leaves the page to a link chosen before the pause is over", () => {
    show();
    type("riv");
    fireEvent.click(screen.getByRole("link", { name: "A result" }));
    pause();
    expect(replace).not.toHaveBeenCalled();
  });

  it("follows a search changed from elsewhere", () => {
    const box = () => screen.getByRole("searchbox");
    const props = { action: "/teams", label: "Search", placeholder: "Search" };
    const { rerender } = render(<LiveSearch {...props} value="riv" />);
    expect(box()).toHaveValue("riv");
    rerender(<LiveSearch {...props} value="" />);
    expect(box()).toHaveValue("");
  });
});
