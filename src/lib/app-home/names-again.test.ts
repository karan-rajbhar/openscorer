import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

// The app has its own copy of React: its hooks run in the one that is here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));

import { readNamesAgain } from "../../../mobile/src/data/list-query";

/**
 * From a match somebody opens a team, changes its name and goes back twice.
 * The match lay open under these pages all the time and is not opened anew.
 */
it("a name or a picture changed here is read again wherever it stands, on the match below too", async () => {
  const queries = new QueryClient();
  const shows = [["app", "team", "t1"], ["matches", "live"], ["matchDetail", "m1"], ["matchBallLog", "m1"], ["myClubs", "me"], ["matchWizardData", "me"]];
  const holdsNone = ["newest-app"];
  for (const key of [...shows, holdsNone]) queries.setQueryData(key, {});
  // The app has its own copy of this class, too.
  await readNamesAgain(queries as never);
  const old = (key: string[]) => queries.getQueryState(key)?.isInvalidated;
  expect(shows.filter((key) => !old(key))).toEqual([]);
  expect(old(holdsNone)).toBe(false);
});
