import {
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
} from "~/lib/auction/types";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { NextRequest } from "next/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";

const state = { ds: new MemoryDataSource() };
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));

import { POST } from "~/app/api/auction/register/route";
import {
  createAuction,
  listRegistrations,
  setRegistrationOpen,
} from "~/lib/auction/store";
import { RegisterForm } from "./register-form";

/**
 * A registration from the form to the document, with nothing mocked but
 * the network and Firestore: the form, the route, and the store's
 * `submitRegistration` on an in-memory data source.
 */

const HOST = "openscorer.example.com";
const T = "tournament-1";

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});

beforeEach(async () => {
  state.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }],
    tournaments: [
      { id: T, name: "Sunday League", created_by: "org", club_id: null },
    ],
  });
  await createAuction(state.ds, "org", T);
  await setRegistrationOpen(state.ds, "org", T, true);
  // The browser's request, as the server receives it from this site.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
    POST(
      new Request(`https://${HOST}${url}`, {
        method: init.method,
        headers: {
          ...(init.headers as Record<string, string>),
          Host: HOST,
          Origin: `https://${HOST}`,
        },
        body: init.body as string,
      }) as unknown as NextRequest,
    ),
  );
  render(
    <RegisterForm
      auctionId={T}
      tournamentName="Sunday League"
      nameMax={MAX_REGISTRATION_NAME}
      noteMax={MAX_REGISTRATION_NOTE}
    />,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("registering for an auction, from the form to the document", () => {
  it("leaves a registration for the organisers, and no player or account", async () => {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Your name"), "Ravi Kumar");
    await user.click(screen.getByRole("radio", { name: "All-rounder" }));
    await user.click(screen.getByRole("radio", { name: "Right-hand bat" }));
    await user.click(screen.getByLabelText("Bowling style"));
    await user.click(
      await screen.findByRole("option", { name: "Right-arm off break" }),
    );
    await user.type(screen.getByLabelText(/^Note/), "Sundays only");
    await user.click(screen.getByRole("button", { name: "Register" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Sent. Sunday League's organisers will add you to the player list.",
    );
    // What the organiser's panel will list.
    expect(await listRegistrations(state.ds, "org", T)).toEqual([
      expect.objectContaining({
        name: "Ravi Kumar",
        role: "all_rounder",
        batting_hand: "right",
        bowling_style: "right_arm_off_break",
        note: "Sundays only",
        status: "pending",
        player_id: null,
      }),
    ]);
    expect(state.ds.all("users").map((u) => u.id)).toEqual(["org"]);
  });

  it("stores the choices left at Not sure as unknown", async () => {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Your name"), "Asha Rao");
    await user.click(screen.getByRole("button", { name: "Register" }));
    await screen.findByRole("status");
    expect(await listRegistrations(state.ds, "org", T)).toEqual([
      expect.objectContaining({
        name: "Asha Rao",
        role: null,
        batting_hand: null,
        bowling_style: null,
        note: null,
      }),
    ]);
  });

  it("tells the player when the organiser has closed registration meanwhile", async () => {
    const user = userEvent.setup();
    await setRegistrationOpen(state.ds, "org", T, false);
    await user.type(screen.getByLabelText("Your name"), "Ravi Kumar");
    await user.click(screen.getByRole("button", { name: "Register" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Registration is closed",
    );
    expect(screen.getByLabelText("Your name")).toHaveValue("Ravi Kumar");
    expect(await listRegistrations(state.ds, "org", T)).toEqual([]);
  });
});
