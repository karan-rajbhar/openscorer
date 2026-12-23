import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReportPdf, plainColours } from "./report-pdf";

/** The sheets html2canvas was asked to draw, by id. */
let drawn: string[];

function report(tag: string) {
  const root = document.createElement("div");
  root.innerHTML = `
    <p hidden data-report-heading>${tag}</p>
    <article class="report-page" id="${tag}-1"></article>
    <article class="report-page" id="${tag}-2"></article>`;
  return root;
}

beforeEach(() => {
  drawn = [];
  document.body.innerHTML = "";
  const append = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, "appendChild").mockImplementation((node) => {
    if (node instanceof HTMLScriptElement) {
      queueMicrotask(() => node.onload?.(new Event("load")));
      return node;
    }
    return append(node);
  });
  Object.assign(window, {
    jspdf: {
      jsPDF: class {
        addPage() {}
        addImage() {}
        output() {
          return new Blob(["pdf"]);
        }
      },
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "html2canvas");
  Reflect.deleteProperty(window, "jspdf");
});

describe("buildReportPdf", () => {
  it("draws its own report only, while the page's streamed copy is still there and then goes", async () => {
    const shown = report("shown");
    // A streamed page arrives in a hidden box at the end of the body, which
    // React removes a moment after it has drawn the page itself.
    const streamed = document.createElement("div");
    streamed.hidden = true;
    streamed.append(report("streamed"));
    document.body.append(shown, streamed);
    Object.assign(window, {
      html2canvas: async (el: HTMLElement) => {
        if (!el.isConnected) {
          throw new Error("Unable to find element in cloned iframe");
        }
        drawn.push(el.id);
        streamed.remove();
        return Object.assign(document.createElement("canvas"), { width: 0 });
      },
    });
    const file = await buildReportPdf("report.pdf", shown);
    expect(file.name).toBe("report.pdf");
    expect(drawn).toEqual(["shown-1", "shown-2"]);
  });
});

describe("plainColours", () => {
  // Tailwind 4 mixes a faded colour (`bg-extra/60`) in oklab; html2canvas
  // stops at the first one, and "Share PDF" never showed.
  const toRgb = (colour: string) => `<${colour}>`;

  it("replaces every colour html2canvas cannot read", () => {
    expect(plainColours("oklab(0.62 0.1 -0.02 / 0.45)", toRgb)).toBe(
      "<oklab(0.62 0.1 -0.02 / 0.45)>",
    );
    expect(plainColours("oklch(0.92 0.004 286)", toRgb)).toBe(
      "<oklch(0.92 0.004 286)>",
    );
    expect(plainColours("lab(50 40 59.5)", toRgb)).toBe("<lab(50 40 59.5)>");
    expect(plainColours("color(srgb 0.1 0.2 0.3 / 0.5)", toRgb)).toBe(
      "<color(srgb 0.1 0.2 0.3 / 0.5)>",
    );
  });

  it("replaces each colour of a shadow and a gradient", () => {
    expect(
      plainColours(
        "oklab(0 0 0 / 0.1) 0px 1px 3px 0px, rgb(0, 0, 0) 0px 0px 0px 1px, lab(1 2 3) 0px 0px",
        toRgb,
      ),
    ).toBe(
      "<oklab(0 0 0 / 0.1)> 0px 1px 3px 0px, rgb(0, 0, 0) 0px 0px 0px 1px, <lab(1 2 3)> 0px 0px",
    );
  });

  it("leaves what it can read alone", () => {
    for (const value of ["rgb(1, 2, 3)", "rgba(0, 0, 0, 0)", "none"]) {
      expect(plainColours(value, toRgb)).toBe(value);
    }
  });
});
