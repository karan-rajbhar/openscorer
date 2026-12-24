// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { InviteMatch } from "~/lib/invite-message";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx`: the app's sheet needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
const out: string[] = [];
Object.assign(parts, {
  useQuery: () => ({ data: [{ id: "i1", email: RAVI, created_at: "2026-12-20T10:00:00Z" }, { id: "i2", email: "noor@example.com" }] }),
  useAct: () => ({ act: (ask: () => Promise<unknown>) => ask(), busy: false }),
  takeScorerInviteBack: (...what: string[]) => { out.push(what.join(" ")); return Promise.resolve({ error: null }); },
  Share: { share: ({ message }: { message: string }) => { out.push(message); return Promise.resolve(); } },
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["card", "press", "switch", "text", "theme"].map((name) => `${APP}/src/ui/${name}`),
  "@/bridge/haptics", "@/data/use-act", "@/ui/button", "@/ui/states", "@/ui/theme", "@tanstack/react-query", "~/app/invitations/actions",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/ui/list", () => vi.importActual(`${APP}/src/ui/list`));

const { InvitedScorers } = (await import("../../../mobile/src/scoring/invited-scorers" as string)) as { InvitedScorers: ComponentType<{ match: InviteMatch; from?: string; offline: boolean }> };
const list = (offline = false) => render(<InvitedScorers match={{ id: "m1", team1: { name: "Lions" }, team2: { name: "Hawks" } } as InviteMatch} from="Asha Rao" offline={offline} />);

beforeEach(() => { cleanup(); out.length = 0; });

describe("who is invited to score and not here yet, in the app", () => {
  it("tells who hears the screen that a tap opens a row, and that it is open", () => {
    const { getAllByTestId } = list();
    const open = () => getAllByTestId("invited").map((row) => row.getAttribute("aria-expanded"));
    expect(open()).toEqual(["false", "false"]);
    fireEvent.click(getAllByTestId("invited")[0]!);
    expect(open()).toEqual(["true", "false"]);
  });

  it("can be sent the message again, or have this match taken out of their invitation", () => {
    const { getAllByTestId, getByTestId } = list();
    fireEvent.click(getAllByTestId("invited")[0]!);
    fireEvent.click(getByTestId("send-again"));
    fireEvent.click(getByTestId("take-back"));
    expect(out).toEqual([expect.stringContaining(`/matches/m1/score?invite=${RAVI}`), "i1 m1"]);
  });

  it("stays as it is without a connection", () => {
    const { getAllByTestId, getByTestId } = list(true);
    fireEvent.click(getAllByTestId("invited")[0]!);
    fireEvent.click(getByTestId("take-back"));
    expect(out).toEqual([]);
  });
});
