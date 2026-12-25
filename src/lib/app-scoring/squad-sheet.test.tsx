// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `app-leaders/page.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, render } = await import("@testing-library/react");
const { finger } = await import("../app-ui/__fixtures__/finger");

const APP = "../../../mobile";
const keyboard = { up: false };
const own: Record<string, unknown> = {
  useKeyboardUp: () => keyboard.up,
  useTeamViewer: () => undefined,
  joining: () => undefined,
  PlayerPicker: ({ rows }: { rows: { id: string; name: string }[] }) => rows.map((r) => <li key={r.id}>{r.name}</li>),
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "card", "go", "list", "sheet", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "@/data/list-query", "@/data/team", "@/matches/replace", "@/teams/name-form", `${APP}/src/scoring/ask`, `${APP}/src/scoring/player-picker`,
  "~/app/matches/[id]/score/screen/call-server", "~/app/matches/[id]/score/useSave", "~/app/teams/actions",
]) vi.doMock(file, () => all);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { SquadSheet } = (await import(`${APP}/src/scoring/squad-sheet` as string)) as { SquadSheet: ComponentType<{ s: object }> };

const squad = (name: string) => [{ user_id: name, user: { full_name: name } }];
const s = {
  showAddPlayerDialog: true, isOffline: false,
  battingTeam: { id: "ta", name: "Lions" }, battingSquad: squad("Asha Rao"), battingSide: {},
  bowlingTeam: { id: "tb", name: "Tigers" }, bowlingSquad: squad("Dev Patel"), fieldingSide: {},
  squadActiveIds: new Set(), squadUsedIds: new Map(), dismissedPlayerIds: new Set(),
};
const listed = () => [...document.querySelectorAll("li")].map((row) => row.textContent);

afterEach(() => { cleanup(); keyboard.up = false; });

it("shows the other side's squad with a finger, but not while a name is typed: that would be gone", () => {
  const { rerender } = render(<SquadSheet s={s} />);
  expect(listed()).toEqual(["Asha Rao"]);
  keyboard.up = true;
  rerender(<SquadSheet s={{ ...s }} />);
  finger(-200);
  expect(listed()).toEqual(["Asha Rao"]);
  keyboard.up = false;
  rerender(<SquadSheet s={{ ...s }} />);
  finger(-200);
  expect(listed()).toEqual(["Dev Patel"]);
});
