import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReportPdf } from "./report-pdf";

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
