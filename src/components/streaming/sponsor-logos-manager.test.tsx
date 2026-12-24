import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const uploadSponsorLogo = vi.fn<
  (form: FormData) => Promise<{ data: never[]; error: null }>
>(async () => ({ data: [], error: null }));
const getSponsorLogos = vi.fn();
const saveSponsorLogos = vi.fn();
vi.mock("~/app/overlay/sponsor-actions", () => ({
  getSponsorLogos: (...args: unknown[]) => getSponsorLogos(...args),
  saveSponsorLogos: (...args: unknown[]) => saveSponsorLogos(...args),
  deleteSponsorLogo: vi.fn(),
  uploadSponsorLogo: (form: FormData) => uploadSponsorLogo(form),
}));
vi.mock("~/lib/image-resize", () => ({
  LOGO_MAX_PX: 512,
  resizeImageFile: vi.fn(),
}));

import { toast } from "sonner";
import { resizeImageFile } from "~/lib/image-resize";
import { SPONSORS_CHANGED } from "~/lib/overlay/sponsor-items";
import { SponsorLogosManager } from "./sponsor-logos-manager";

async function uploadLogo(file: File) {
  render(<SponsorLogosManager scope="club" scopeId="c1" />);
  fireEvent.change(screen.getByLabelText(/^Logo/), {
    target: { files: [file] },
  });
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Smith Builders" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Add|Upload/ }));
  await waitFor(() => expect(uploadSponsorLogo).toHaveBeenCalled());
  return uploadSponsorLogo.mock.calls[0]![0].get("file") as File;
}

describe("SponsorLogosManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSponsorLogos.mockResolvedValue({ data: [], error: null });
  });

  it("scales a raster logo down before uploading it", async () => {
    const photo = new File([new Uint8Array(900_000)], "logo.png", {
      type: "image/png",
    });
    const small = new File([new Uint8Array(20_000)], "logo.webp", {
      type: "image/webp",
    });
    vi.mocked(resizeImageFile).mockResolvedValueOnce(small);
    expect(await uploadLogo(photo)).toBe(small);
    expect(resizeImageFile).toHaveBeenCalledWith(photo, 512);
  });

  it("sends an SVG as it is", async () => {
    const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    expect(await uploadLogo(svg)).toBe(svg);
    expect(resizeImageFile).not.toHaveBeenCalled();
  });

  const acme = {
    id: "s1",
    name: "Acme",
    logo_url: "https://s/1.png",
    slots: ["corner", "break"],
  };
  const boxes = () => screen.getAllByRole("checkbox", { name: "Show it on the stream" });

  it("asks one thing of each: whether the stream shows it", async () => {
    getSponsorLogos.mockResolvedValue({ data: [acme], error: null });
    saveSponsorLogos.mockResolvedValue({
      data: [{ ...acme, slots: ["break"] }],
      error: null,
    });
    render(<SponsorLogosManager scope="club" scopeId="c1" />);
    await screen.findByLabelText("Sponsor name");
    // Theirs, and that of the next one to be added.
    expect(screen.getAllByRole("checkbox")).toEqual(boxes());
    expect(boxes()).toHaveLength(2);
    expect(boxes()[0]).toBeChecked();
    fireEvent.click(boxes()[0]!);
    // A place that nothing shows stays as it came.
    await waitFor(() =>
      expect(saveSponsorLogos).toHaveBeenCalledWith("club", "c1", [
        { id: "s1", name: "Acme", slots: ["break"] },
      ]),
    );
    await waitFor(() => expect(boxes()[0]).not.toBeChecked());
  });

  it("shows them as they are when somebody else changed them meanwhile", async () => {
    getSponsorLogos.mockResolvedValueOnce({ data: [acme], error: null });
    getSponsorLogos.mockResolvedValue({
      data: [acme, { ...acme, id: "s2", name: "Bay Print" }],
      error: null,
    });
    saveSponsorLogos.mockResolvedValue({ data: null, error: SPONSORS_CHANGED });
    render(<SponsorLogosManager scope="club" scopeId="c1" />);
    const field = await screen.findByDisplayValue("Acme");
    fireEvent.change(field, { target: { value: "Acme Paints" } });
    fireEvent.blur(field);
    expect(await screen.findByDisplayValue("Bay Print")).toBeInTheDocument();
    // The name that was not saved is not there either.
    expect(screen.getByDisplayValue("Acme")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith(SPONSORS_CHANGED);
  });
});
