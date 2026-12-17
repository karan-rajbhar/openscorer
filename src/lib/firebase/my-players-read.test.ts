import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type Doc } from "./datasource";
import { readMyPlayers } from "./my-players-read";
import { QueryBuilder } from "./query-builder";
import { builderContextFor } from "./server-client";
import type { TableName } from "./types";

function clientOver(data: Record<string, Doc[]>) {
  const { ctx } = builderContextFor(new MemoryDataSource(data), null);
  return {
    from: <T extends TableName>(table: T) => new QueryBuilder<T>(ctx, table),
  };
}

const entry = (id: string, name: string) => ({
  user_id: id,
  user: { id, full_name: name, username: null, avatar_url: null },
});
const team = (
  id: string,
  day: number,
  who: Partial<Doc>,
  roster: unknown[],
): Doc => ({
  id,
  name: `Team ${id}`,
  created_at: `2026-12-${String(day).padStart(2, "0")}T02:00:00.000Z`,
  created_by: "someone",
  captain_id: null,
  vice_captain_id: null,
  roster,
  ...who,
});

describe("readMyPlayers", () => {
  it("is the people of the teams the user made, leads or plays in, each once", async () => {
    const db = clientOver({
      teams: [
        team("made", 12, { created_by: "me" }, [
          entry("u1", "Rahul Patil"),
          entry("u2", "Sagar More"),
        ]),
        team("leads", 5, { captain_id: "me" }, [
          entry("u1", "Rahul Patil"),
          entry("u3", "Amit Kale"),
        ]),
        team("plays", 13, {}, [
          entry("me", "Asha Scorer"),
          entry("u4", "Nilesh Jadhav"),
        ]),
        // Nothing to do with them.
        team("other", 13, {}, [entry("u9", "A Stranger")]),
      ],
      team_players: [
        {
          id: "tp1",
          team_id: "plays",
          user_id: "me",
          created_at: "2026-12-13T02:00:00.000Z",
        },
        {
          id: "tp2",
          team_id: "made",
          user_id: "me",
          created_at: "2026-12-12T02:00:00.000Z",
        },
        {
          id: "tp3",
          team_id: "other",
          user_id: "u9",
          created_at: "2026-12-13T02:00:00.000Z",
        },
      ],
    });
    const { data, error } = await readMyPlayers(db, "me");
    expect(error).toBeNull();
    expect(data?.map((p) => `${p.name} ${p.teams}`)).toEqual([
      "Rahul Patil 2",
      "Asha Scorer 1",
      "Nilesh Jadhav 1",
      "Sagar More 1",
      "Amit Kale 1",
    ]);
  });

  it("answers nobody for someone with no teams", async () => {
    const db = clientOver({ teams: [], team_players: [] });
    expect(await readMyPlayers(db, "me")).toEqual({ data: [], error: null });
  });
});
