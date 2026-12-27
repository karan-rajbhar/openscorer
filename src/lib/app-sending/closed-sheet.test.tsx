// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `settings.test.tsx`: a sheet of the app needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const NOOR = "noor@example.com";
/** Every toast, in order. */
const said: string[] = [];
const says = (words: string) => void said.push(words);
let answer: (is: object) => void;
const ask = () => new Promise<object>((go) => { answer = go; });
Object.assign(parts, {
  toast: { success: says, error: says },
  useQueryClient: () => ({ invalidateQueries: () => Promise.resolve() }),
  inviteClubMember: ask,
  setPlayerClaimEmail: ask,
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs", "expo-router"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/env", "bridge/toast", "claims/use-send-link", "data/club", "ui/button", "ui/choices", "ui/field", "ui/go", "ui/list", "ui/load-state", "ui/states", "ui/text", "ui/theme"].map((name) => `@/${name}`),
  "expo-router", `${APP}/src/clubs/member-rows`, "@tanstack/react-query", "~/app/clubs/actions", "~/app/teams/actions", "~/lib/auth",
]) vi.doMock(file, () => parts);
for (const name of ["react", "zustand/esm/index.mjs"]) vi.doMock(`${APP}/node_modules/${name}`, () => vi.importActual(name.split("/")[0]!));
vi.doMock("@/data/use-act", () => vi.importActual(`${APP}/src/data/use-act`));

type Sheet = ComponentType<Record<string, unknown>>;
const { Invite } = (await import(`${APP}/src/clubs/member-views` as string)) as { Invite: Sheet };
const { ClaimProfile } = (await import(`${APP}/src/teams/player-views` as string)) as { ClaimProfile: Sheet };

beforeEach(() => { cleanup(); said.length = 0; });

describe.each([
  ["to a club", () => <Invite d={{ club: { id: "c1", name: "Riverside" } }} />, "invite-email", "invite", { success: true, status: "invited", message: "Invite saved. Send them the message below.", shareEmail: NOOR }, "send-invite"],
  ["to a player's own profile", () => <ClaimProfile d={{ team: { id: "t1", name: "Lions" } }} viewer={{ claims: {} }} player={{ user_id: "p1", user: { full_name: "Noor Khan" } }} />, "claim-email", "save-claim", { error: null, maskedEmail: "n…@example.com", shareEmail: NOOR }, "send-claim"],
])("an invitation by email %s, in the app", (_, sheet, field, button, saved, message) => {
  const sent = () => {
    const page = render(sheet());
    fireEvent.input(page.getByTestId(field), { target: { value: NOOR } });
    fireEvent.click(page.getByTestId(button));
    return page;
  };

  it("that is saved once its sheet is closed is told in a toast, as nobody sees the message for them", async () => {
    sent().unmount();
    await act(async () => answer(saved));
    expect(said).toEqual([`${NOOR} is invited. Tell them: no email is sent from here.`]);
  });

  it("has the message for them in the sheet that is still open, and no toast", async () => {
    const page = sent();
    await act(async () => answer(saved));
    expect(page.getByTestId(message)).toBeTruthy();
    expect(said).toEqual([]);
  });

  it("that is refused says why, closed or not", async () => {
    sent().unmount();
    await act(async () => answer({ error: "Enter a valid email address" }));
    expect(said).toEqual(["Enter a valid email address"]);
  });
});

it("says who is in the club now, when they had an account and the sheet is closed", async () => {
  const page = render(<Invite d={{ club: { id: "c1", name: "Riverside" } }} />);
  fireEvent.input(page.getByTestId("invite-email"), { target: { value: NOOR } });
  fireEvent.click(page.getByTestId("invite"));
  page.unmount();
  await act(async () => answer({ success: true, status: "added", message: "Noor Khan is now a member of the club.", shareEmail: null }));
  expect(said).toEqual(["Noor Khan is now a member of the club."]);
});
