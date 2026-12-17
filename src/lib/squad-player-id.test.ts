// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  canDeriveSquadPlayerId,
  SQUAD_REQUEST_ID,
  squadPlayerIdOf,
} from "./squad-player-id";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("the id of a player added to a squad by name", () => {
  it("is the same for the same team and request, wherever it is worked out", async () => {
    const id = await squadPlayerIdOf("team-1", "1766000000000_ab12cd3");
    expect(id).toMatch(UUID);
    expect(await squadPlayerIdOf("team-1", "1766000000000_ab12cd3")).toBe(id);
    // As the server's own hashing gives it.
    const hex = createHash("sha256")
      .update("squad-new-player:team-1:1766000000000_ab12cd3")
      .digest("hex");
    expect(id.replace(/-/g, "")).toBe(hex.slice(0, 32));
  });

  it("differs by request and by team", async () => {
    const a = await squadPlayerIdOf("team-1", "1766000000000_ab12cd3");
    expect(await squadPlayerIdOf("team-1", "1766000000001_ab12cd3")).not.toBe(
      a,
    );
    expect(await squadPlayerIdOf("team-2", "1766000000000_ab12cd3")).not.toBe(
      a,
    );
  });

  it("can be worked out here, and takes the queue's request ids", () => {
    expect(canDeriveSquadPlayerId()).toBe(true);
    expect(SQUAD_REQUEST_ID.test("1766000000000_ab12cd3")).toBe(true);
    expect(SQUAD_REQUEST_ID.test("x")).toBe(false);
    expect(SQUAD_REQUEST_ID.test("has spaces in it")).toBe(false);
  });
});
