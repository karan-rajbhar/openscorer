import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { RegisterForm } from "./register-form";

beforeAll(() => {
  // What the select's list needs and jsdom lacks.
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});

const fetchMock = vi.fn();

const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const theForm = (
  <RegisterForm
    auctionId="tournament-1"
    tournamentName="Sunday League"
    nameMax={60}
    noteMax={200}
  />
);

function renderForm() {
  return render(theForm);
}

const nameField = () => screen.getByLabelText("Your name") as HTMLInputElement;
const noteField = () => screen.getByLabelText(/^Note/) as HTMLTextAreaElement;
const honeypot = () =>
  document.querySelector('input[name="website"]') as HTMLInputElement;
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

/** The body of the one request the form made. */
function sentBody(): Record<string, unknown> {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
  expect(url).toBe("/api/auction/register");
  expect(init.method).toBe("POST");
  expect(init.headers).toEqual({ "Content-Type": "application/json" });
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answer(200, { ok: true }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RegisterForm", () => {
  it("says what happens to what is entered", () => {
    renderForm();
    expect(
      screen.getByText(/The organisers of Sunday League see what you enter/),
    ).toBeInTheDocument();
    expect(screen.getByText(/no phone number, no email/)).toBeInTheDocument();
    // Nothing asks for contact details.
    expect(screen.queryByLabelText(/phone|email|mobile/i)).toBeNull();
  });

  it("asks for a name before sending anything", async () => {
    renderForm();
    expect(nameField()).toBeRequired();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter your name",
    );
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(nameField()).toHaveFocus();

    fireEvent.change(nameField(), { target: { value: " R " } });
    expect(screen.queryByRole("alert")).toBeNull();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter your name",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("takes a phone number for no name, and says which name was sent", async () => {
    renderForm();
    fireEvent.change(nameField(), { target: { value: "98765 43210" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your name");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(nameField(), { target: { value: "Asha Rao 98765 43210" } });
    send();
    expect(await screen.findByText("Name sent: Asha Rao")).toBeInTheDocument();
  });

  it("sends a name alone, with nothing chosen", async () => {
    renderForm();
    // "Not sure" is each choice's starting answer.
    expect(screen.getAllByRole("radio", { name: "Not sure" })).toHaveLength(2);
    for (const radio of screen.getAllByRole("radio", { name: "Not sure" })) {
      expect(radio).toBeChecked();
    }
    expect(screen.getByLabelText("Bowling style")).toHaveTextContent(
      "Not sure",
    );
    fireEvent.change(nameField(), { target: { value: "  Ravi Kumar " } });
    send();
    await screen.findByRole("status");
    expect(sentBody()).toEqual({
      auctionId: "tournament-1",
      name: "Ravi Kumar",
      website: "",
    });
  });

  it("sends the chosen options and then says it was sent", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(nameField(), "Ravi Kumar");
    await user.click(screen.getByRole("radio", { name: "Bowler" }));
    await user.click(screen.getByRole("radio", { name: "Left-hand bat" }));
    await user.click(screen.getByLabelText("Bowling style"));
    await user.click(
      await screen.findByRole("option", { name: "Left-arm orthodox" }),
    );
    await user.type(noteField(), "Free on Sundays");
    await user.click(screen.getByRole("button", { name: "Register" }));

    const sent = await screen.findByRole("status");
    expect(sent).toHaveTextContent(
      "Sent. Sunday League's organisers will add you to the player list.",
    );
    expect(sent).toHaveFocus();
    expect(screen.getByText("Name sent: Ravi Kumar")).toBeInTheDocument();
    expect(sentBody()).toEqual({
      auctionId: "tournament-1",
      name: "Ravi Kumar",
      role: "bowler",
      batting_hand: "left",
      bowling_style: "left_arm_orthodox",
      note: "Free on Sundays",
      website: "",
    });
    // The form has gone: a second tap cannot send it again.
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
    // The way to follow the auction on the day.
    expect(
      screen.getByRole("link", { name: "Follow the auction" }),
    ).toHaveAttribute("href", "/tournaments/tournament-1/auction");

    await user.click(
      screen.getByRole("button", { name: "Register someone else" }),
    );
    expect(nameField()).toHaveValue("");
    expect(nameField()).toHaveFocus();
    expect(noteField()).toHaveValue("");
    expect(screen.getByRole("radio", { name: "Bowler" })).not.toBeChecked();
  });

  it("shows a refusal in the route's words and keeps the form", async () => {
    fetchMock.mockResolvedValue(
      answer(409, {
        error: { code: "closed", message: "Registration is closed" },
      }),
    );
    renderForm();
    fireEvent.change(nameField(), { target: { value: "Ravi Kumar" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Registration is closed",
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(nameField()).toHaveValue("Ravi Kumar");
  });

  it("says to wait when too many are registering", async () => {
    fetchMock.mockResolvedValue(
      answer(429, {
        error: {
          code: "rate_limited",
          message:
            "Too many registrations just now. Wait a minute and try again",
        },
      }),
    );
    renderForm();
    fireEvent.change(nameField(), { target: { value: "Ravi Kumar" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many registrations just now. Wait a minute and try again",
    );
  });

  it("keeps a technical answer to itself", async () => {
    fetchMock.mockResolvedValue(
      answer(403, {
        error: {
          code: "bad_origin",
          message: "Cross-origin requests are not allowed",
        },
      }),
    );
    renderForm();
    fireEvent.change(nameField(), { target: { value: "Ravi Kumar" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not send your registration. Try again.",
    );
    // An answer that is not JSON at all (a proxy's error page) too.
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not send your registration. Try again.",
    );
  });

  it("keeps what was typed when the network fails, and sends it on the next try", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderForm();
    await user.type(nameField(), "Ravi Kumar");
    await user.click(screen.getByRole("radio", { name: "All-rounder" }));
    await user.type(noteField(), "Free on Sundays");
    await user.click(screen.getByRole("button", { name: "Register" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server. Try again.",
    );
    expect(nameField()).toHaveValue("Ravi Kumar");
    expect(noteField()).toHaveValue("Free on Sundays");
    expect(screen.getByRole("radio", { name: "All-rounder" })).toBeChecked();
    expect(screen.queryByRole("status")).toBeNull();

    fetchMock.mockResolvedValue(answer(200, { ok: true }));
    await user.click(screen.getByRole("button", { name: "Register" }));
    await screen.findByRole("status");
    expect(
      JSON.parse(fetchMock.mock.calls[1]![1].body as string),
    ).toMatchObject({ name: "Ravi Kumar", role: "all_rounder" });
  });

  it("does not send twice while a registration is on its way", async () => {
    let finish: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderForm();
    fireEvent.change(nameField(), { target: { value: "Ravi Kumar" } });
    send();
    const button = screen.getByRole("button", { name: "Register" });
    await waitFor(() => expect(button).toBeDisabled());
    fireEvent.submit(button.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(answer(200, { ok: true }));
    await screen.findByRole("status");
  });

  it("keeps the honeypot away from people: no label, no tab stop, hidden from screen readers", async () => {
    const user = userEvent.setup();
    renderForm();
    const trap = honeypot();
    expect(trap).toBeInTheDocument();
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap).toHaveAttribute("autocomplete", "off");
    expect(trap.labels).toHaveLength(0);
    expect(screen.queryByLabelText(/website/i)).toBeNull();
    // The name and the note are the only boxes a person can find.
    expect(screen.getAllByRole("textbox")).toEqual([nameField(), noteField()]);

    // Tabbing from the top to the button never lands on it.
    const button = screen.getByRole("button", { name: "Register" });
    for (let stops = 0; stops < 12 && document.activeElement !== button; ) {
      await user.tab();
      stops += 1;
      expect(document.activeElement).not.toBe(trap);
    }
    expect(button).toHaveFocus();
  });

  it("sends what a script put in the honeypot, for the route to drop", async () => {
    renderForm();
    fireEvent.change(nameField(), { target: { value: "Ravi Kumar" } });
    fireEvent.change(honeypot(), { target: { value: "https://spam.example" } });
    send();
    await screen.findByRole("status");
    expect(sentBody()).toMatchObject({ website: "https://spam.example" });
  });
});

describe("on a phone still loading the page's code", () => {
  it("keeps what was typed before the code arrived", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(theForm);
    nameField().value = "Aman Verma";
    noteField().value = "Free on Sundays";
    render(theForm, { container, hydrate: true });
    // The next answer redraws the form from what it holds.
    fireEvent.click(screen.getByLabelText("Bowler"));
    expect(nameField().value).toBe("Aman Verma");
    expect(noteField().value).toBe("Free on Sundays");
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody()).toMatchObject({
      name: "Aman Verma",
      note: "Free on Sundays",
      role: "bowler",
    });
  });
});
