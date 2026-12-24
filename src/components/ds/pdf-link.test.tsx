import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FileText } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { Toaster } from "~/components/ui/toaster";
import { PdfLink } from "./pdf-link";
import { ShareMenu } from "./share-menu";

const SAID = "Making the PDF";

/** What the browser does after the page's own code: it follows each tap that nothing has held up. */
const follows = vi.fn<(href: string | null) => void>();
function browser(event: Event) {
  const link = (event.target as Element).closest("a");
  if (link && !event.defaultPrevented) follows(link.getAttribute("href"));
  event.preventDefault();
}

beforeEach(() => {
  toast.dismiss();
  follows.mockReset();
  window.addEventListener("click", browser);
  return () => window.removeEventListener("click", browser);
});

describe("a link to a report", () => {
  it("says at the tap that the PDF is being made, once however often it is tapped, and lets the browser save it", async () => {
    render(<><PdfLink href="/matches/m1/report.pdf">Report</PdfLink><Toaster /></>);
    const link = screen.getByRole("link", { name: "Report" });
    expect(link).toHaveAttribute("download");
    expect(screen.queryByText(SAID)).toBeNull();
    fireEvent.click(link);
    fireEvent.click(link);
    expect(await screen.findByText("Your browser saves it in a moment.")).toBeInTheDocument();
    expect(screen.getAllByText(SAID)).toHaveLength(1);
    expect(follows.mock.calls).toEqual([["/matches/m1/report.pdf"], ["/matches/m1/report.pdf"]]);
  });

  it("does the same in the Share menu, which closes as for every other item", async () => {
    render(<><ShareMenu items={[{ label: "Report (PDF)", icon: FileText, file: "/report.pdf" }]} /><Toaster /></>);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Share" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Report (PDF)" }));
    expect(await screen.findByText(SAID)).toBeInTheDocument();
    expect(follows.mock.calls).toEqual([["/report.pdf"]]);
    await waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
  });
});
