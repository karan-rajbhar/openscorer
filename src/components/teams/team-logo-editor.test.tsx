import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { removeTeamLogo, updateTeamLogo } from "~/app/teams/actions";
import { cropPhoto, openPhoto } from "~/lib/image-resize";
import { TeamLogoEditor } from "./team-logo-editor";

vi.mock("~/app/teams/actions", () => ({
  updateTeamLogo: vi.fn(),
  removeTeamLogo: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/image-resize", () => ({
  openPhoto: vi.fn(),
  cropPhoto: vi.fn(),
}));

const SAVED = "https://files.example/t1.webp";
const made = new File(["square"], "photo.webp", { type: "image/webp" });

const choose = (type: string) => {
  const file = new File(["x"], "team", { type });
  fireEvent.change(screen.getByLabelText("Team photo"), {
    target: { files: [file] },
  });
  return file;
};

beforeEach(() => {
  vi.clearAllMocks();
  URL.revokeObjectURL = vi.fn();
  vi.mocked(openPhoto).mockResolvedValue({
    width: 800,
    height: 400,
    whole: true,
    blob: new Blob(["x"], { type: "image/webp" }),
    url: "blob:team",
  });
  vi.mocked(cropPhoto).mockResolvedValue(made);
  vi.mocked(updateTeamLogo).mockResolvedValue({ data: SAVED, error: null });
  render(<TeamLogoEditor teamId="t1" teamName="Lions" shortName="LIO" />);
});

describe("a team's photo", () => {
  it("is positioned over the places it shows, then saved", async () => {
    choose("image/png");
    expect(
      await screen.findByRole("dialog", { name: "Position the team photo" }),
    ).toBeInTheDocument();
    for (const place of ["Team page", "Lists, scores", "Auction screen"]) {
      expect(screen.getByText(place)).toBeInTheDocument();
    }
    expect(updateTeamLogo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    await waitFor(() =>
      expect(updateTeamLogo).toHaveBeenCalledWith("t1", made),
    );
    // A drawn logo starts whole: as wide as the square, empty above and below.
    expect(vi.mocked(cropPhoto).mock.calls[0]![1]).toEqual({
      x: 0,
      y: -200,
      size: 800,
    });
    expect(await screen.findByAltText("Lions logo")).toHaveAttribute(
      "src",
      SAVED,
    );
    expect(screen.getByRole("button", { name: "Adjust" })).toBeEnabled();
  });

  it("goes back to positioning when it could not be saved", async () => {
    vi.mocked(updateTeamLogo).mockResolvedValue({ data: null, error: "Full" });
    choose("image/jpeg");
    fireEvent.click(await screen.findByRole("button", { name: "Use photo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Full"));
    expect(
      await screen.findByRole("dialog", { name: "Position the team photo" }),
    ).toBeInTheDocument();
  });

  it("is saved as it is when it is an SVG", async () => {
    const file = choose("image/svg+xml");
    await waitFor(() =>
      expect(updateTeamLogo).toHaveBeenCalledWith("t1", file),
    );
    expect(openPhoto).not.toHaveBeenCalled();
  });

  it("says so when the browser cannot read it", async () => {
    vi.mocked(openPhoto).mockResolvedValue(null);
    choose("image/heic");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/could not be read/),
      ),
    );
    expect(updateTeamLogo).not.toHaveBeenCalled();
  });

  it("can be taken down", async () => {
    vi.mocked(removeTeamLogo).mockResolvedValue({ error: null });
    choose("image/svg+xml");
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByAltText("Lions logo")).toBeNull());
    expect(screen.getByText("LIO")).toBeInTheDocument();
  });
});
