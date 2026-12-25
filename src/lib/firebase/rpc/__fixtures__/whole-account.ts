import type { Firestore } from "firebase-admin/firestore";
import { AUCTION_LIVE, AUCTION_LOTS, AUCTION_POOL, AUCTION_REGISTRATIONS, AUCTION_RESULTS, AUCTIONS } from "~/lib/auction/types";
import { auctionRow, poolRow } from "~/lib/auction/rows";
import type { NamedPlayer } from "~/lib/claims/types";
import { playedAuction } from "~/test/played-auction";
import { serializableFirestore } from "~/test/serializable-firestore";
import type { Doc, MemoryDataSource } from "../../datasource";
import { refreshPlayerIdentity } from "../../denorm";
import { derivedFieldsDataSource } from "../../derived-fields";
import { GoldenReplay, SYNTHETIC_ROSTERS, syntheticTables, type BallSpec } from "../../scoring/__fixtures__/golden";
import { stage2Driver } from "../../scoring/__fixtures__/stage2";
import { claimIdOf } from "../claim-docs";

/** The one who goes: a player of Alpha, among everything else. */
export const UID = "a1";
/** Whoever they were before they had an account; it went into them. */
export const GUEST = "guest-1";

const photo = (path: string) => `https://files.example/v0/b/x/o/user-avatars%2F${path}?alt=media&token=t`;

/** Everything that says who they were. */
export const WHO = {
  name: "Edvin Norling",
  handle: "edvin_n",
  email: "edvin.norling@mail.example",
  phone: "+910000012345",
  photo: photo(`${UID}%2Fme.jpg`),
  city: "Old Harbour",
  guestName: "E. Norling (guest)",
  guestHandle: "norling_guest",
  guestPhoto: photo(`${GUEST}%2Fguest.jpg`),
};

const AT = "2026-12-01T09:00:00.000Z";
const guest: NamedPlayer = {
  id: GUEST, name: WHO.guestName, photo: WHO.guestPhoto, teams: [{ id: "TA", name: "Alpha" }], moreTeams: 0, matches: 1, runs: 4, wickets: 0, lastPlayed: AT,
};

/**
 * Somebody with a part in every collection there is: captain, scorer, owner,
 * organiser, buyer and sold player of an auction, member, invited, inviting,
 * claimed, merged, followed. `M` is live and they are at the crease; `OLD` is
 * over. Scored by the engine; the rest is as the app writes it.
 */
export async function wholeAccount() {
  const tables = syntheticTables({ overs_per_innings: 1, wickets_per_innings: 3, created_at: AT });
  const live = tables.matches![0]!;
  tables.matches = [
    // Theirs to score, with another; the ground knows them as umpire too.
    { ...live, id: "M", overs_per_innings: 2, match_admins: [UID, "co"], match_streamers: [UID, "b4"], umpire1_name: WHO.name, umpire2_name: "Asha More" },
    { ...live, id: "OLD", created_by: UID, match_admins: ["co"], scorer_name: WHO.name },
    // Nobody but them can score it, and it has not begun.
    { ...live, id: "NEXT", status: "scheduled", created_by: UID, match_admins: [], tournament_id: null, innings_summary: [] },
    // They have no part in it.
    { ...live, id: "OTHER", status: "scheduled", created_by: "b1", match_admins: [], tournament_id: null, innings_summary: [], umpire1_name: WHO.name },
  ];
  const innings = tables.innings![0]!;
  tables.innings = [innings, { ...innings, id: "OLD1", match_id: "OLD" }];
  tables.users = [
    ...tables.users!.map((u) => ({ ...u, username: `${u.id}_plays`, avatar_url: null, is_placeholder: false, created_at: AT })),
    { id: "co", full_name: "Mina Holt", username: "mina", avatar_url: null, is_placeholder: false },
    { id: "admin-user", full_name: "Ravi Shinde", username: "ravi", avatar_url: null, is_placeholder: false },
    { id: "named", full_name: "Noor Dale", username: "noor", avatar_url: null, is_placeholder: true },
  ].map((u) =>
    u.id === UID
      ? {
          ...u, full_name: WHO.name, username: WHO.handle, avatar_url: WHO.photo, avatar_source: "upload", location: WHO.city,
          playing_role: "all_rounder", batting_hand: "left", bowling_style: "leg_break",
        }
      : u,
  );
  tables.teams = tables.teams!.map((t) =>
    t.id === "TA" ? { ...t, created_by: "admin-user", captain_id: UID, vice_captain_id: "a2", club_id: "C1" } : { ...t, created_by: "b1", captain_id: "b1", vice_captain_id: UID, club_id: "C2" },
  );
  tables.tournaments = [
    // All its matches are theirs to score, with another.
    { id: "T1", name: "Cup", created_by: UID, club_id: "C1", status: "ongoing", scorer_ids: [UID, "co"] },
    // Nobody else runs this one.
    { id: "T0", name: "Last Cup", created_by: UID, club_id: null, status: "completed" },
  ];

  const side = stage2Driver(tables);
  const raw: MemoryDataSource = side.ds;
  const ds = derivedFieldsDataSource(raw);
  const db = serializableFirestore(raw) as unknown as Firestore;
  const add = (table: string, ...docs: Doc[]) => ds.insert(table, docs);

  await add("clubs",
    { id: "C1", name: "Harbour CC", owner_id: UID, contact_email: "Edvin.Norling@mail.example", contact_phone: WHO.phone },
    { id: "C2", name: "Hill CC", owner_id: "b1", contact_email: "hill@mail.example", contact_phone: null });
  await add("club_memberships",
    { id: "m1", club_id: "C1", user_id: UID, role: "owner", status: "active" },
    { id: "m2", club_id: "C1", user_id: "a2", role: "admin", status: "active" },
    { id: "m3", club_id: "C2", user_id: UID, role: "member", status: "active" },
    { id: "m4", club_id: "C2", user_id: "b1", role: "owner", status: "active" });
  await add("club_seasons", { id: "s1", club_id: "C1", name: "Winter", is_current: true });
  await add("club_hall_of_fame",
    { id: "h1", club_id: "C1", player_id: UID, category: "batting", title: `${WHO.name} makes 150`, description: `What an evening for ${WHO.name}.`, created_by: "a2" },
    { id: "h2", club_id: "C1", player_id: "a3", category: "bowling", title: "Seven for ten", description: null, created_by: UID });
  await add("club_invitations",
    { id: "ci1", club_id: "C2", invited_by: "b1", email: WHO.email, phone: null, user_id: UID, status: "accepted" },
    { id: "ci2", club_id: "C2", invited_by: "b1", email: null, phone: WHO.phone, user_id: null, status: "pending" },
    { id: "ci3", club_id: "C1", invited_by: UID, email: "guest@mail.example", phone: null, user_id: null, status: "pending" });
  await add("tournament_registrations", { id: "tr1", tournament_id: "T1", team_id: "TA", registered_by: UID, approved_by: UID, status: "approved" });
  await add("tournament_standings", { id: "ts1", tournament_id: "T1", team_id: "TA", points: 2 });

  await add("users_private",
    { id: UID, email: WHO.email, phone: WHO.phone, created_at: AT, updated_at: AT },
    { id: "a2", email: "a2@mail.example", phone: null, created_at: AT, updated_at: AT },
    // Somebody was added to a squad with their address and never became them.
    { id: "named", email: WHO.email, phone: null, created_at: AT, updated_at: AT });
  await add("usernames", { id: WHO.handle, user_id: UID, taken_at: AT }, { id: "mina", user_id: "co", taken_at: AT });
  await add("account_usage", { id: UID, day: "2026-12-24", counts: { invite: 2 } }, { id: "co", day: "2026-12-24", counts: { invite: 1 } });
  await add("turns", { id: "x", until: AT });

  await add("invitations",
    { id: "i1", email: WHO.email, invited_by: "b1", status: "accepted", accepted_by: UID, scorer_match_ids: ["M"] },
    // One invitation, two matches: one is nobody's without them.
    { id: "i2", email: "new@mail.example", invited_by: UID, status: "pending", accepted_by: null, scorer_match_ids: ["NEXT", "OTHER"], streamer_match_ids: ["NEXT"], auction_owner_keys: ["a|t1"], auction_ids: ["a"] },
    { id: "i3", email: "later@mail.example", invited_by: UID, status: "pending", accepted_by: null, scorer_match_ids: ["NEXT"] },
    { id: "i4", email: "here@mail.example", invited_by: UID, status: "accepted", accepted_by: "co", scorer_match_ids: ["OLD"] },
    // To score all of two tournaments: one goes on without them.
    { id: "i5", email: "third@mail.example", invited_by: UID, status: "pending", accepted_by: null, scorer_tournament_ids: ["T0", "T1"] });

  await add("follows",
    { id: UID, user_id: UID, targets: ["team:TB", "player:b1"], updated_at: AT },
    { id: "b1", user_id: "b1", targets: ["team:TA", `player:${UID}`, "player:a2"], updated_at: AT },
    { id: "b2", user_id: "b2", targets: ["player:a2"], updated_at: AT });
  await add("blocks", { id: UID, user_id: UID, ids: ["b5"], updated_at: AT }, { id: "b1", user_id: "b1", ids: ["b5", UID], updated_at: AT });
  await add("moderators", { id: UID }, { id: "co" });
  // Reported themselves, as whoever they were before too, and they reported somebody's team.
  const report = { times: 1, open_at: AT, closed_at: null, done: [] };
  const said = (by: string, text: string | null) => ({ key: `k_${by}`, by, why: "other", text, at: AT });
  await add("reports",
    { id: `player_${UID}`, kind: "player", target_id: UID, name: WHO.name, maker_id: UID, reporters: ["b1"], said: [said("b1", `${WHO.name} is not a name`)], ...report },
    { id: `player_${GUEST}`, kind: "player", target_id: GUEST, name: WHO.guestName, maker_id: GUEST, reporters: ["b1"], said: [said("b1", null)], ...report },
    { id: "team_TB", kind: "team", target_id: "TB", name: "Beta", maker_id: "b1", reporters: [UID, "a2"], said: [said(UID, `Call me: ${WHO.phone}`), said("a2", "A rude name")], ...report, times: 2 });
  await add("push_subscriptions",
    { id: "d1", user_id: UID, endpoint: "https://fcm.googleapis.com/1", p256dh: "k", auth: "a", created_at: AT, updated_at: AT },
    { id: "d2", user_id: "b1", endpoint: "https://fcm.googleapis.com/2", p256dh: "k", auth: "a", created_at: AT, updated_at: AT });
  await add("push_log", { id: "OLD", sent: ["started"], updated_at: AT });

  await add("stream_channels",
    { id: "ch1", club_id: null, owner_id: UID, name: "My camera", match_id: "M", created_by: UID },
    { id: "ch2", club_id: "C1", owner_id: null, name: "Ground 1", match_id: "M", created_by: UID });
  await add("producer_tokens",
    { id: "tk1", match_id: "M", secret_hash: "00", created_by: UID, created_at: AT },
    { id: "tk2", match_id: "OTHER", secret_hash: "01", created_by: "b1", created_at: AT });
  const overlay = (id: string): Doc => ({
    id, match_id: id, version: 3, at: 1, last_command_id: null, cue: null,
    strap: { id: "s", type: "custom", title: "Welcome", subtitle: `Scored by ${WHO.name}`, durationMs: 8000, at: 1 },
    scene: { layout: "top", tickerText: `Umpires: ${WHO.name} and Asha More` },
    snapshots: {
      leaderboard: { title: "Most runs", metric: "Runs", rows: [{ name: WHO.name, value: 9, detail: "1 inns", playerId: UID }, { name: "Player A2", value: 5, detail: "1 inns", playerId: "a2" }] },
      series: { [UID]: { matches: 1, runs: 9 } },
    },
  });
  await add("overlay_state", overlay("M"), overlay("OLD"));

  // Two owners of one team, and both bought and sold: one auction of two.
  const { auction, pool, results } = JSON.parse(
    JSON.stringify(playedAuction({ names: [WHO.name], trades: 1 })).split('"p0"').join(`"${UID}"`),
  ) as ReturnType<typeof playedAuction>;
  const sold = results!.sales.find((s) => s.player_id === UID)!;
  auction!.teams[0]!.owners = [{ id: UID, name: WHO.name }, { id: "b2", name: "Player B2" }];
  pool!.players[0] = { ...pool!.players[0]!, username: WHO.handle, avatar_url: WHO.photo, role: "all_rounder", batting_hand: "left", bowling_style: "leg_break" };
  await add("tournaments", { id: "a", name: "Winter Cup", created_by: "b1", club_id: null, status: "completed" });
  await add(AUCTIONS, auctionRow({ ...auction!, created_by: "b1" }));
  await add(AUCTION_POOL, poolRow(pool!));
  await add(AUCTION_RESULTS, results as unknown as Doc);
  const last = { seq: 1, player_id: UID, name: WHO.name, outcome: "sold", team_id: sold.team_id, price: sold.price, at: AT };
  await add(AUCTION_LIVE, { id: "a", status: "finished", lot: null, last, undo: 1, teams: [], lots: 1, draw_from: null, screen: "auto", rev: 7, results_version: 1, version: 9, recent_command_ids: [], updated_at: AT });
  const lot = { auction_id: "a", run: 1, category_id: null, base: 1000, reoffer: false, opened_by: "b1", opened_at: AT, removed: [], outcome: null };
  await add(AUCTION_LOTS,
    { id: "a_1", ...lot, seq: 1, player_id: UID, name: WHO.name, was_unsold: { player_id: UID, name: WHO.name, lot: 0, rounds: 1, at: AT }, bids: [{ id: "b", team_id: "t0", amount: 2000, by: "b2", at: AT }] },
    { id: "a_2", ...lot, seq: 2, player_id: "p1", name: "Player 2", was_unsold: null, bids: [{ id: "c", team_id: "t0", amount: 1500, by: UID, at: AT }] });
  await add(AUCTION_REGISTRATIONS,
    { id: "r1", auction_id: "a", name: WHO.name, name_key: WHO.name.toLowerCase(), role: null, note: `Call ${WHO.phone}`, status: "approved", player_id: UID, decided_by: "b1", created_at: AT, updated_at: AT },
    { id: "r2", auction_id: "a", name: "Player 2", name_key: "player 2", role: null, note: null, status: "approved", player_id: "p1", decided_by: UID, created_at: AT, updated_at: AT });

  const claim = { player: guest, how: "asked", said: { TA: "admin-user" }, team_ids: ["TA"], asks: [], waits_for: [], asked_at: AT, updated_at: AT };
  await add("player_claims",
    { id: claimIdOf(GUEST, UID), player_id: GUEST, user_id: UID, state: "done", moved: 1, ...claim },
    // Somebody else had asked for the same player, and was told no.
    { id: claimIdOf(GUEST, "b3"), player_id: GUEST, user_id: "b3", state: "refused", moved: 0, ...claim, said: {} },
    // Waits for them to answer, or for their vice-captain.
    { id: claimIdOf("named", "b5"), player_id: "named", user_id: "b5", state: "asked", moved: 0, ...claim, player: { ...guest, id: "named", name: "Noor Dale", photo: null }, said: {}, asks: [UID, "a2"] });
  await add("player_merges", {
    id: GUEST, to: UID, username: WHO.guestHandle, how: "asked", by: ["admin-user"], begun_at: AT, done_at: AT, matches: ["OLD"],
    squads: [{ id: "tp_guest", team_id: "TA", user_id: GUEST }],
    profile: { id: GUEST, full_name: WHO.guestName, username: WHO.guestHandle, avatar_url: WHO.guestPhoto, location: WHO.city, is_placeholder: true },
  });
  await add("player_links",
    { id: "l1", player_id: "named", made_by: UID, made_at: AT, until: AT, used_by: null },
    { id: "l2", player_id: GUEST, made_by: "admin-user", made_at: AT, until: AT, used_by: UID },
    { id: "l3", player_id: "named", made_by: "b1", made_at: AT, until: AT, used_by: null, doubted: [UID] });
  await add("squad_leavers", { id: "TC_a1", team_id: "TC", user_id: UID, left_at: AT }, { id: "TC_b1", team_id: "TC", user_id: "b1", left_at: AT });
  await add("corrections",
    { id: "c1", match_id: "OLD", innings_id: "OLD1", at: AT, by_uid: UID, by_name: WHO.name, note: { kind: "ball" }, entries: [] },
    { id: "c2", match_id: "OLD", innings_id: "OLD1", at: AT, by_uid: "co", by_name: "Mina Holt", note: { kind: "ball" }, entries: [] });

  // The squads as the teams show them, then the cricket, scored by them.
  for (const team of ["TA", "TB"]) await add("team_players", ...raw.all("team_players").filter((r) => r.team_id === team));
  side.ctx.uid = UID;
  side.ctx.scorerName = WHO.name;
  const score = async (match: string, ...balls: BallSpec[]) => {
    const replay = new GoldenReplay(side, match, SYNTHETIC_ROSTERS);
    for (const ball of balls) {
      const said = await replay.step({ kind: "ball", ball });
      if (said instanceof Error) throw said;
    }
  };
  // Runs and a wicket of theirs, and caught by them to end it.
  await score("OLD", { batsman: UID, nonStriker: "a2", runs: 4 }, { runs: 1 }, { runs: 2 }, { runs: 0 }, { runs: 0 }, { runs: 0 });
  await score("OLD", { bowler: UID, runs: 1 }, { wicket: "bowled" }, { runs: 0 }, { runs: 0 }, { runs: 0 }, { wicket: "caught", fielder: UID });
  await score("M", { batsman: "a2", nonStriker: UID, runs: 1 }, { runs: 2 });
  await add("ball_logs", { id: "OLD1", match_id: "OLD", innings_id: "OLD1", stamp: "x", overs: raw.all("overs").filter((o) => o.innings_id === "OLD1"), built_at: AT });
  await refreshPlayerIdentity(raw, UID);

  return { raw, ds, db, side, score };
}

/** Every document of every collection, by where it is. */
export function everything(raw: MemoryDataSource): Map<string, Doc> {
  const { tables } = raw as unknown as { tables: Map<string, Map<string, Doc>> };
  return new Map([...tables].flatMap(([table, docs]) => [...docs.values()].map((d): [string, Doc] => [`${table}/${d.id}`, structuredClone(d)])));
}
