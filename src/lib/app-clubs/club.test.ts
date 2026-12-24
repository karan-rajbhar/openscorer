import { describe, expect, it } from "vitest";
import {
  candidateNote,
  clubChanges,
  clubFields,
  clubFormOf,
  clubProblems,
  clubSocials,
  clubTabs,
  clubToDo,
  contactLinks,
  inMemberOrder,
  inviteText,
  memberActs,
  membersAsked,
  nextSeasonName,
  roleWord,
  seasonChoices,
  teamNote,
  tournamentNote,
  type Contact,
} from "../../../mobile/src/clubs/club";

const SITE = "https://openscorer.in";
const NOTHING = { matches: 0, played: false, teams: 0, tournaments: 0, honours: 0 };
const values = (tabs: { value: string }[]) => tabs.map((t) => t.value);

describe("a club's tabs", () => {
  it("are those with something in them; who runs it gets those to begin, too", () => {
    expect(values(clubTabs(NOTHING, false))).toEqual(["overview", "members"]);
    expect(values(clubTabs({ ...NOTHING, matches: 3, teams: 1 }, false))).toEqual(["overview", "matches", "teams", "members"]);
    // Figures come with the first match played, for nobody before that.
    expect(values(clubTabs(NOTHING, true))).toEqual(["overview", "matches", "teams", "tournaments", "members", "hall-of-fame"]);
    expect(values(clubTabs({ matches: 1, played: true, teams: 1, tournaments: 1, honours: 1 }, false))).toHaveLength(7);
  });
});

describe("what waits for who runs the club", () => {
  const admin = { isAdmin: true, members: 1, invites: [] };
  const invite = { id: "i1", email: "a@example.com", created_at: null };

  it("is a new club's first steps, and later only what is open", () => {
    expect(clubToDo({ logo_url: null }, 0, admin)).toEqual(["teams", "crest", "members"]);
    expect(clubToDo({ logo_url: "x" }, 2, { ...admin, members: 12 })).toEqual([]);
    // Those asked have not come: asking more is not what waits.
    expect(clubToDo({ logo_url: "x" }, 2, { ...admin, invites: [invite] })).toEqual(["invites"]);
  });

  it("is nothing for a visitor", () => {
    expect(clubToDo({ logo_url: null }, 0, { ...admin, isAdmin: false, invites: [invite] })).toEqual([]);
  });
});

describe("how to reach a club", () => {
  const links = (club: Parameters<typeof contactLinks>[0], phone: "ios" | "android" = "android") => Object.fromEntries(contactLinks(club, phone).map((l) => [l.kind, l.url])) as Partial<Record<Contact, string>>;

  it("is only what it has given", () => {
    expect(contactLinks({}, "android")).toEqual([]);
    expect(contactLinks({ location: "  ", contact_phone: "", social_links: { instagram: " " } }, "ios")).toEqual([]);
  });

  it("opens the phone's own maps", () => {
    expect(links({ location: "Hill Road, Pune" }).map).toBe("https://www.google.com/maps/search/?api=1&query=Hill%20Road%2C%20Pune");
    expect(links({ location: "Hill Road, Pune" }, "ios").map).toBe("https://maps.apple.com/?q=Hill%20Road%2C%20Pune");
  });

  it("finds WhatsApp by a number with its country, or one of ours", () => {
    expect(links({ contact_phone: "+44 20 7946 0958" })).toEqual({ call: "tel:+442079460958", whatsapp: "https://wa.me/442079460958" });
    expect(links({ contact_phone: "098765 43210" }).whatsapp).toBe("https://wa.me/919876543210");
    expect(links({ contact_phone: "0044 20 7946 0958" }).whatsapp).toBe("https://wa.me/442079460958");
    // A landline: called, not written to.
    expect(links({ contact_phone: "020 2553 0000" })).toEqual({ call: "tel:02025530000" });
  });

  it("takes a handle, an address, and one without its https", () => {
    expect(links({ website_url: "riverside.example", social_links: { instagram: "@riverside", youtube: "riverside", twitter: "https://x.com/riverside" } })).toEqual({
      website: "https://riverside.example",
      instagram: "https://www.instagram.com/riverside",
      youtube: "https://www.youtube.com/@riverside",
      x: "https://x.com/riverside",
    });
    expect(links({ website_url: "https://riverside.example/a", social_links: { instagram: "instagram.com/riverside", youtube: "channel/UC123" } })).toEqual({
      website: "https://riverside.example/a",
      instagram: "https://instagram.com/riverside",
      youtube: "https://www.youtube.com/channel/UC123",
    });
  });
});

describe("a club's people", () => {
  const person = (id: string, role: string, full_name: string) => ({ role, user: { id, full_name, avatar_url: null } });

  it("have the owner and the admins first", () => {
    const people = [person("1", "member", "Asha"), person("2", "admin", "Zoya"), person("3", "owner", "Mira"), person("4", "admin", "Bela")];
    expect(inMemberOrder(people).map((m) => m.user.full_name)).toEqual(["Mira", "Bela", "Zoya", "Asha"]);
    expect([roleWord("admin"), roleWord("team_manager"), roleWord("member"), roleWord(null)]).toEqual(["Admin", "Team manager", null, null]);
  });

  it("are asked for once by who runs the club: the first answer has everybody", () => {
    expect([30, 130, 1000].map((shown) => membersAsked({ isAdmin: true }, shown))).toEqual([undefined, undefined, undefined]);
    expect([30, 100, 130, 1000].map((shown) => membersAsked({ isAdmin: false }, shown))).toEqual([undefined, undefined, 130, 1000]);
    expect(membersAsked(null, 130)).toBe(130);
  });

  it("are changed by who the server lets change them", () => {
    const owner = { isOwner: true, isAdmin: true };
    const admin = { isOwner: false, isAdmin: true };
    expect(memberActs(owner, person("1", "member", "Asha"), "9")).toEqual(["admin", "remove"]);
    expect(memberActs(owner, person("2", "admin", "Zoya"), "9")).toEqual(["member", "remove"]);
    expect(memberActs(admin, person("1", "member", "Asha"), "9")).toEqual(["remove"]);
    expect(memberActs(admin, person("2", "admin", "Zoya"), "9")).toEqual([]);
    expect(memberActs(owner, person("3", "owner", "Mira"), "9")).toEqual([]);
    // Oneself: that is leaving, and stands elsewhere.
    expect(memberActs(owner, person("9", "admin", "Me"), "9")).toEqual([]);
    expect(memberActs(null, person("1", "member", "Asha"), "9")).toEqual([]);
  });

  it("are asked with a link to the club that knows their email", () => {
    const text = inviteText(null, { id: "c1", name: "Riverside CC" }, "new+1@example.com", SITE);
    expect(text).toContain("Someone invited you to join Riverside CC on OpenScorer");
    const link = new URL(/https:\S+/.exec(text)![0]);
    expect([link.pathname, link.searchParams.get("invite")]).toEqual(["/clubs/c1", "new+1@example.com"]);
  });
});

describe("a club's teams and tournaments", () => {
  it("say who plays, and why a team is offered", () => {
    expect(teamNote({})).toBe("No players yet");
    expect(teamNote({ _count: [{ count: 1 }], captain: { full_name: "Asha" } })).toBe("1 player · Captain Asha");
    expect(candidateNote({ canAdd: true, inOtherClub: true, playedForClub: true })).toBe("It leaves the club it is in. Played in this club's matches");
    expect(candidateNote({ canAdd: false, inOtherClub: false, playedForClub: true })).toBe("Its captain or maker has to add it");
  });

  it("know what is on by its days, whatever was last set", () => {
    const today = "2026-12-23";
    const cup = (status: string, start_date: string | null, end_date: string | null) => tournamentNote({ status, start_date, end_date }, today);
    expect(cup("upcoming", "2026-12-20", "2026-12-28")).toEqual({ dates: "20 Dec to 28 Dec 2026", on: true });
    expect(cup("ongoing", "2026-11-01", "2026-12-01").on).toBe(false);
    expect(cup("upcoming", "2027-01-05", null).on).toBe(false);
    expect(cup("cancelled", "2026-12-20", "2026-12-28")).toEqual({ dates: "20 Dec to 28 Dec 2026 · Cancelled", on: false });
    expect(cup("upcoming", "2026-12-23", "2026-12-23")).toEqual({ dates: "23 Dec 2026", on: true });
    expect(cup("upcoming", null, null)).toEqual({ dates: null, on: false });
  });
});

describe("a club's seasons", () => {
  const seasons = [{ id: "s26", name: "2026", start_date: "2026-01-01", end_date: "2026-12-31" }];

  it("are offered with the rest, when something is in none", () => {
    expect(seasonChoices([], [{ date: "2026-05-05" }])).toEqual([]);
    expect(seasonChoices(seasons, [{ date: "2026-05-05" }])).toEqual([["s26", "2026"]]);
    expect(seasonChoices(seasons, [{ date: "2025-05-05" }])).toEqual([["s26", "2026"], ["none", "Other"]]);
  });

  it("begin with the first year not taken", () => {
    expect(nextSeasonName([], 2026)).toBe("2026");
    expect(nextSeasonName([{ name: " 2026" }, { name: "2027" }], 2026)).toBe("2028");
    // With more words around it the year is there all the same.
    expect(nextSeasonName([{ name: "Season 2026" }], 2026)).toBe("2027");
  });
});

describe("making and changing a club", () => {
  const stored = { name: "Riverside CC", short_name: "RCC", location: null, club_type: "school", founded_year: 1998, social_links: { instagram: "riverside", facebook: "riverside" } };
  const form = clubFormOf(stored);

  it("begins with what is stored", () => {
    expect(form).toMatchObject({ name: "Riverside CC", short: "RCC", place: "", kind: "school", founded: "1998", instagram: "riverside" });
    expect(clubFormOf()).toMatchObject({ name: "", kind: "community", founded: "" });
  });

  it("sends all of it, since the server empties what is left out", () => {
    expect(clubFields({ ...form, name: " Riverside " })).toEqual({
      name: "Riverside", short_name: "RCC", location: "", description: "", contact_email: "", contact_phone: "", website_url: "", club_type: "school", founded_year: "1998",
    });
    // A link the app has no line for is kept.
    expect(clubSocials({ ...form, instagram: "", twitter: " @rcc " }, stored.social_links)).toEqual({ facebook: "riverside", twitter: "@rcc" });
  });

  it("saves only the parts that changed", () => {
    expect(clubChanges(form, { ...form, name: "Riverside CC " })).toEqual({ fields: false, socials: false });
    expect(clubChanges(form, { ...form, place: "Pune" })).toEqual({ fields: true, socials: false });
    expect(clubChanges(form, { ...form, youtube: "x" })).toEqual({ fields: false, socials: true });
  });

  it("says what cannot be saved", () => {
    expect(clubProblems(clubFormOf(), 2026)).toEqual({});
    expect(clubProblems({ ...form, email: "a@b", founded: "2030" }, 2026)).toEqual({ email: "This is not an email address", founded: "A year up to 2026" });
    expect(clubProblems({ ...form, email: "a@b.in", founded: "19" }, 2026)).toEqual({ founded: "A year up to 2026" });
  });
});
