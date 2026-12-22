import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { EditProfileDialog } from "./edit-profile-dialog";
import * as actions from "~/app/players/actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("~/app/players/actions", () => ({
  updateProfile: vi.fn(),
  updateProfilePhoto: vi.fn(),
  removeProfilePhoto: vi.fn(),
}));

const refreshUser = vi.fn(async () => undefined);
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ refreshUser }) }));

const squarePhoto = vi.fn();
vi.mock("~/lib/image-resize", () => ({
  squarePhoto: (file: File) => squarePhoto(file) as unknown,
}));

describe("EditProfileDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps Save disabled until something changes", () => {
    render(<EditProfileDialog currentName="Karan R" current={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /Edit profile/i }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("saves the trimmed name and location", async () => {
    vi.mocked(actions.updateProfile).mockResolvedValue({ success: true });
    render(
      <EditProfileDialog
        currentName="Karan R"
        current={{ batting_hand: "left" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Edit profile/i }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "  Karan   Rajbhar " },
    });
    fireEvent.change(screen.getByLabelText("Location"), {
      target: { value: "Pune" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(actions.updateProfile).toHaveBeenCalledWith({
        full_name: "Karan Rajbhar",
        location: "Pune",
        playing_role: "",
        batting_hand: "left",
        bowling_style: "",
      }),
    );
  });

  const openWith = (avatar_url: string | null) => {
    render(<EditProfileDialog currentName="Asha" current={{ avatar_url }} />);
    fireEvent.click(screen.getByRole("button", { name: /Edit profile/i }));
  };
  const pick = () =>
    fireEvent.change(screen.getByLabelText("Profile photo"), {
      target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] },
    });

  it("uploads the cropped photo, and only that, on Save", async () => {
    URL.createObjectURL = vi.fn(() => "blob:me");
    URL.revokeObjectURL = vi.fn();
    const cropped = new File(["y"], "photo.jpg", { type: "image/jpeg" });
    squarePhoto.mockResolvedValue(cropped);
    vi.mocked(actions.updateProfilePhoto).mockResolvedValue({
      url: "https://x/y",
      error: null,
    });
    openWith(null);
    pick();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    expect(actions.updateProfilePhoto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(refreshUser).toHaveBeenCalled());
    expect(actions.updateProfilePhoto).toHaveBeenCalledWith(cropped);
    expect(actions.updateProfile).not.toHaveBeenCalled();
  });

  it("says so when the picture cannot be read, and never sends the original", async () => {
    squarePhoto.mockResolvedValue(null);
    openWith(null);
    pick();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be read",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("refreshes the header when the photo was saved but the name refused", async () => {
    squarePhoto.mockResolvedValue(new File(["y"], "p.jpg", { type: "image/jpeg" }));
    vi.mocked(actions.updateProfilePhoto).mockResolvedValue({
      url: "https://x/new",
      error: null,
    });
    vi.mocked(actions.updateProfile).mockResolvedValue({
      success: false,
      error: "Too many changes",
    });
    openWith("https://x/old");
    pick();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: "Another Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(actions.updateProfile).toHaveBeenCalled());
    await waitFor(() => expect(refreshUser).toHaveBeenCalledTimes(1));
  });

  it("removes the photo on Save", async () => {
    vi.mocked(actions.removeProfilePhoto).mockResolvedValue({
      url: null,
      error: null,
    });
    openWith("https://x/old");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(actions.removeProfilePhoto).toHaveBeenCalled());
  });
});
