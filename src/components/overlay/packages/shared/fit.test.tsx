// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fit, fitOf, nameForms, namesInLine, teamForms } from "./fit";

describe("which form fits, and how large", () => {
  it("keeps the first one at its largest while it fits", () => {
    expect(fitOf([300, 180], 320, 40, 28)).toEqual({ form: 0, size: 40 });
  });
  it("makes it smaller before it takes another", () => {
    expect(fitOf([400, 180], 320, 40, 28)).toEqual({ form: 0, size: 32 });
  });
  it("takes the next one, largest again, where it would get too small", () => {
    expect(fitOf([600, 300], 320, 40, 28)).toEqual({ form: 1, size: 40 });
  });
  it("cuts only the last one", () => {
    expect(fitOf([900, 800], 320, 40, 28)).toEqual({ form: 1, size: 28 });
  });
});

describe("the forms of a name", () => {
  it("goes from the whole name to the surname", () => {
    expect(nameForms("Venkatanarasimha Raghavan")).toEqual([
      "Venkatanarasimha Raghavan",
      "V. Raghavan",
      "Raghavan",
    ]);
  });
  it("has none that is cut: the whole surname may still fit", () => {
    expect(nameForms("Maximiliano Featherstonehaugh-Worthington")).toEqual([
      "Maximiliano Featherstonehaugh-Worthington",
      "M. Featherstonehaugh-Worthington",
      "Featherstonehaugh-Worthington",
    ]);
    expect(nameForms("Arun Kumar Raghavan")).toEqual(["Arun Kumar Raghavan", "A. K. Raghavan", "A. Raghavan", "Raghavan"]);
  });
  it("is only one where nothing is shorter", () => {
    expect(nameForms("Raj")).toEqual(["Raj"]);
    expect(nameForms(null)).toEqual([]);
  });
  it("goes from a team's name to its code", () => {
    expect(teamForms("Riverside Rangers", "RIV")).toEqual(["Riverside Rangers", "RIV"]);
    expect(teamForms("Reds", null)).toEqual(["Reds", "RED"]);
  });
});

describe("names in one line", () => {
  it("are the surnames, then fewer of them, where they have no room: how many more there are is said", () => {
    expect(namesInLine(["Omar Siddiqui", "Venkatanarasimha Raghavan", "Dev Nair"])).toEqual([
      ["Omar Siddiqui", "Venkatanarasimha Raghavan", "Dev Nair"],
      ["Siddiqui", "Raghavan", "Nair"],
      ["Siddiqui", "Raghavan and 1 more"],
      ["Siddiqui and 2 more"],
    ]);
  });
  it("are left alone where there is nothing to shorten", () => {
    expect(namesInLine(["Raj"])).toEqual([["Raj"]]);
    expect(namesInLine([])).toEqual([[]]);
  });
});

describe("Fit", () => {
  // Every letter is half as wide as it is high.
  const room = 200;
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(room);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? "").length * Number.parseFloat(this.style.fontSize || "0") * 0.5;
    });
  });
  afterEach(() => vi.restoreAllMocks());
  const shown = (c: HTMLElement) => c.querySelector("span > span") as HTMLElement;

  it("shows a short text at its largest", () => {
    const { container } = render(<Fit forms="Ravi Iyer" max={40} min={24} />);
    expect(shown(container).textContent).toBe("Ravi Iyer");
    expect(shown(container).style.fontSize).toBe("40px");
  });
  it("shows a longer one smaller, and says it once", () => {
    const { container } = render(<Fit forms="Tom Ashby-Moor" max={40} min={24} />);
    expect(shown(container).style.fontSize).toBe("28px");
    expect(container.textContent).toBe("Tom Ashby-Moor");
  });
  it("keeps a little room free, as letters do not shrink evenly: the last one would be cut", () => {
    const { container } = render(<Fit forms="Tom Ashby-Moor" max={40} min={24} />);
    expect(shown(container).offsetWidth * 1.008).toBeLessThan(room);
  });
  it("lets a shorter name stand in for one that has no room", () => {
    const { container } = render(<Fit forms={nameForms("Guillermina Santamaria")} max={40} min={24} />);
    expect(shown(container).textContent).toBe("G. Santamaria");
  });
  it("draws the one that fits its own way", () => {
    const { container } = render(
      <Fit forms={["Siddiqui / Raghavan / Nair", "Siddiqui / Nair"]} max={40} min={24}>
        {(form) => <b>form {form}</b>}
      </Fit>,
    );
    expect(shown(container).innerHTML).toBe("<b>form 1</b>");
  });
  it("measures again when the text changes", () => {
    const { container, rerender } = render(<Fit forms="Tom Ashby-Moor" max={40} min={24} />);
    act(() => rerender(<Fit forms="Ed" max={40} min={24} />));
    expect(shown(container).textContent).toBe("Ed");
    expect(shown(container).style.fontSize).toBe("40px");
  });
});
