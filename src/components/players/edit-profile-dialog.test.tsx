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

const openPhoto = vi.fn();
const cropPhoto = vi.fn();
vi.mock("~/lib/image-resize", () => ({
  openPhoto: (file: File) => openPhoto(file) as unknown,
  cropPhoto: (photo: unknown, crop: unknown) =>
    cropPhoto(photo, crop) as unknown,
}));

/** What the browser read: a tall picture, its middle square from y 200. */
const TALL = { blob: new Blob(), url: "blob:tall", width: 600, height: 1000 };

describe("EditProfileDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:me");
    URL.revokeObjectURL = vi.fn();
    openPhoto.mockResolvedValue(TALL);
    cropPhoto.mockResolvedValue(
      new File(["y"], "photo.jpg", { type: "image/jpeg" }),
    );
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
    // The name at the top of the page is theirs too, whether or not it can be asked for.
    await waitFor(() => expect(refreshUser).toHaveBeenCalledWith({ full_name: "Karan Rajbhar" }));
  });

  const openWith = (avatar_url: string | null) => {
    render(<EditProfileDialog currentName="Asha" current={{ avatar_url }} />);
    fireEvent.click(screen.getByRole("button", { name: /Edit profile/i }));
  };
  const pick = () =>
    fireEvent.change(screen.getByLabelText("Profile photo"), {
      target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] },
    });

  const position = () =>
    screen.findByRole("button", { name: /Photo position/ });
  const use = async () => {
    await position();
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    await waitFor(() =>
      expect(screen.queryByText("Position your photo")).toBeNull(),
    );
  };

  it("uploads the photo as positioned, and only that, on Save", async () => {
    const cropped = new File(["z"], "photo.jpg", { type: "image/jpeg" });
    cropPhoto.mockResolvedValue(cropped);
    vi.mocked(actions.updateProfilePhoto).mockResolvedValue({
      url: "https://x/y",
      error: null,
    });
    openWith(null);
    pick();
    // Both ways others see it are there before anything is chosen.
    await position();
    expect(screen.getByText("Profile and lists")).toBeInTheDocument();
    expect(screen.getByText("Auction screen")).toBeInTheDocument();
    fireEvent.keyDown(await position(), { key: "ArrowDown" });
    fireEvent.change(screen.getByLabelText("Zoom"), { target: { value: "2" } });
    await use();
    expect(cropPhoto).toHaveBeenCalledWith(TALL, { x: 150, y: 320, size: 300 });
    expect(screen.getByRole("button", { name: "Change photo" })).toHaveFocus();
    expect(actions.updateProfilePhoto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(refreshUser).toHaveBeenCalled());
    expect(actions.updateProfilePhoto).toHaveBeenCalledWith(cropped);
    expect(actions.updateProfile).not.toHaveBeenCalled();
  });

  it("keeps the photo there was when positioning is cancelled", async () => {
    openWith(null);
    pick();
    await position();
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel" }).at(-1)!);
    await waitFor(() =>
      expect(screen.queryByText("Position your photo")).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "Add photo" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(cropPhoto).not.toHaveBeenCalled();
  });

  it("opens the same photo where it was left, to adjust it", async () => {
    openWith(null);
    pick();
    fireEvent.keyDown(await position(), { key: "ArrowDown" });
    await use();
    fireEvent.click(screen.getByRole("button", { name: "Adjust" }));
    fireEvent.keyDown(await position(), { key: "ArrowDown" });
    await use();
    expect(openPhoto).toHaveBeenCalledTimes(1);
    expect(cropPhoto).toHaveBeenLastCalledWith(
      TALL,
      expect.objectContaining({ y: 140, size: 600 }),
    );
  });

  it("stays on the photo, and says so, when it cannot be prepared", async () => {
    cropPhoto.mockResolvedValue(null);
    openWith(null);
    pick();
    await position();
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
    expect(await position()).toBeInTheDocument();
  });

  it("says so when the picture cannot be read, and never sends the original", async () => {
    openPhoto.mockResolvedValue(null);
    openWith(null);
    pick();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be read",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("refreshes the header when the photo was saved but the name refused", async () => {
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
    await use();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: "Another Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(actions.updateProfile).toHaveBeenCalled());
    await waitFor(() => expect(refreshUser).toHaveBeenCalledTimes(1));
    expect(refreshUser).toHaveBeenCalledWith({ avatar_url: "https://x/new" });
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
    await waitFor(() => expect(refreshUser).toHaveBeenCalledWith({ avatar_url: undefined }));
  });
});
