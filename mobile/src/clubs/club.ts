/** What a club's page shows to whom, and how it says it. No phone code: tested with the site. */
import type { MemberRow } from "~/app/clubs/[id]/club-view";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { clubSeasonOf, NO_SEASON, type SeasonSpan } from "~/lib/club-seasons";
import { dateRange, shortDate } from "~/lib/dates";
import { invitedTo } from "~/lib/invited";
import { compareNames } from "~/lib/player-order";

/** By the names the site's links use ("?tab=hall-of-fame"). */
const TABS = [
  ["overview", "Overview"],
  ["matches", "Matches"],
  ["teams", "Teams"],
  ["stats", "Stats"],
  ["tournaments", "Tournaments"],
  ["members", "Members"],
  ["hall-of-fame", "Honours"],
] as const;
export type ClubTab = (typeof TABS)[number][0];

interface ClubHas { matches: number; played: boolean; teams: number; tournaments: number; honours: number }

/** The tabs with something in them. Who runs the club gets the others too, to begin them. */
export function clubTabs(has: ClubHas, admin: boolean): { value: ClubTab; label: string }[] {
  const there: Record<ClubTab, boolean> = {
    overview: true,
    matches: has.matches > 0 || admin,
    teams: has.teams > 0 || admin,
    stats: has.played,
    tournaments: has.tournaments > 0 || admin,
    members: true,
    "hall-of-fame": has.honours > 0 || admin,
  };
  return TABS.filter(([value]) => there[value]).map(([value, label]) => ({ value, label }));
}

export type ToDo = "invites" | "teams" | "crest" | "members";

/** What waits for the people who run it, the most pressing first. */
export function clubToDo(club: { logo_url: string | null }, teams: number, viewer: Pick<ClubViewerInfo, "isAdmin" | "members" | "invites">): ToDo[] {
  if (!viewer.isAdmin) return [];
  const waiting = viewer.invites.length;
  return [
    waiting > 0 && ("invites" as const),
    teams === 0 && ("teams" as const),
    !club.logo_url && ("crest" as const),
    waiting === 0 && viewer.members <= 1 && ("members" as const),
  ].filter((t): t is ToDo => Boolean(t));
}

// --- how to reach it ---------------------------------------------------------

export type Contact = "call" | "whatsapp" | "email" | "map" | "website" | "instagram" | "youtube" | "x";
export interface ContactLink { kind: Contact; label: string; url: string }

/** What people paste into a "handle" box: "@club", a whole address, or one without its https. */
function profileUrl(typed: string, base: string): string {
  const value = typed.trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^www\.|^[\w-]+(\.[\w-]+)+\//i.test(value)) return `https://${value}`;
  return `${base}${value.replace(/^@/, "")}`;
}

/** WhatsApp knows a number by its country: given, or ours for a mobile number of ten digits. */
function whatsAppNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (/^\s*\+/.test(phone)) return digits;
  if (/^00/.test(digits)) return digits.slice(2);
  const mobile = digits.replace(/^0/, "");
  return /^[6-9]\d{9}$/.test(mobile) ? `91${mobile}` : null;
}

interface Reachable {
  location?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  website_url?: string | null;
  social_links?: Record<string, string> | null;
}

/** Only what the club has given. */
export function contactLinks(club: Reachable, phone: "ios" | "android"): ContactLink[] {
  const links: ContactLink[] = [];
  const add = (kind: Contact, label: string, url: string | null | undefined) => {
    if (url) links.push({ kind, label, url });
  };
  const number = club.contact_phone?.trim();
  const whatsApp = number ? whatsAppNumber(number) : null;
  const place = club.location?.trim();
  const { instagram, youtube, twitter } = club.social_links ?? {};
  add("call", "Call", number && `tel:${number.replace(/[^\d+]/g, "")}`);
  add("whatsapp", "WhatsApp", whatsApp && `https://wa.me/${whatsApp}`);
  add("email", "Email", club.contact_email?.trim() && `mailto:${club.contact_email.trim()}`);
  add("map", "Map", place && `${phone === "ios" ? "https://maps.apple.com/?q=" : "https://www.google.com/maps/search/?api=1&query="}${encodeURIComponent(place)}`);
  add("website", "Website", club.website_url?.trim() && profileUrl(club.website_url, "https://"));
  add("instagram", "Instagram", instagram?.trim() && profileUrl(instagram, "https://www.instagram.com/"));
  add("youtube", "YouTube", youtube?.trim() && profileUrl(youtube, youtube.includes("/") ? "https://www.youtube.com/" : "https://www.youtube.com/@"));
  add("x", "X", twitter?.trim() && profileUrl(twitter, "https://x.com/"));
  return links;
}

// --- its people --------------------------------------------------------------

const rank = (m: Pick<MemberRow, "role">) => (m.role === "owner" ? 0 : m.role === "admin" ? 1 : 2);

/** Who runs the club first, then by name. */
export const inMemberOrder = <M extends Pick<MemberRow, "role" | "user">>(members: readonly M[]): M[] =>
  [...members].sort((a, b) => rank(a) - rank(b) || compareNames(a.user?.full_name, b.user?.full_name));

/** How many to ask for, to show `shown`: a hundred come unasked, and who runs the club is given everybody. */
export const membersAsked = (viewer: Pick<ClubViewerInfo, "isAdmin"> | null, shown: number): number | undefined => (viewer?.isAdmin || shown <= 100 ? undefined : shown);

/** "Admin", "Coach"; nothing for a member, whom everybody else is. */
export const roleWord = (role: string | null | undefined): string | null =>
  !role || role === "member" ? null : `${role.charAt(0).toUpperCase()}${role.slice(1).replace(/_/g, " ")}`;

export type MemberAct = "admin" | "member" | "remove";

/** What this person may do about a member, as the server decides it: only the owner makes and unmakes admins. */
export function memberActs(viewer: Pick<ClubViewerInfo, "isOwner" | "isAdmin"> | null | undefined, member: Pick<MemberRow, "role" | "user">, me: string | undefined): MemberAct[] {
  if (!viewer?.isAdmin || member.role === "owner" || member.user?.id === me) return [];
  const isAdmin = member.role === "admin";
  if (viewer.isOwner) return [isAdmin ? "member" : "admin", "remove"];
  return isAdmin ? [] : ["remove"];
}

/** Signs in the one who was asked by this email, and goes on to `next`. */
export const signInLink = (site: string, email: string, next: string) => `${site}/auth/login?invite=${encodeURIComponent(email).replace("%40", "@")}&next=${encodeURIComponent(next)}`;

/** For someone whose email has no account yet: signing in with it makes them a member. */
export const inviteText = (inviter: string | null | undefined, club: { id: string; name: string }, email: string, site: string) =>
  `${inviter?.trim() || "Someone"} invited you to join ${club.name} on OpenScorer\n` +
  `Open ${site}${invitedTo(`/clubs/${club.id}`, email)} and sign in with Google using ${email}.`;

export const clubLinkText = (club: { id: string; name: string }, site: string) => `${club.name} on OpenScorer\n${site}/clubs/${club.id}`;

// --- its teams ---------------------------------------------------------------

/** Under a team the club could take in: why it is offered, or who has to add it. */
export function candidateNote(team: { canAdd: boolean; inOtherClub: boolean; playedForClub: boolean }): string {
  if (!team.canAdd) return "Its captain or maker has to add it";
  const why = team.playedForClub ? "Played in this club's matches" : "Yours";
  // First, as large text may cut the rest.
  return team.inOtherClub ? `It leaves the club it is in. ${why}` : why;
}

/** "14 players · Captain Asha Rao". */
export const teamNote = (team: { _count?: readonly { count: number }[]; captain?: { full_name: string } | null }): string => {
  const players = team._count?.[0]?.count ?? 0;
  return [players ? `${players} ${players === 1 ? "player" : "players"}` : "No players yet", team.captain && `Captain ${team.captain.full_name}`].filter(Boolean).join(" · ");
};

// --- its tournaments ---------------------------------------------------------

interface Dated { status: string | null; start_date: string | null; end_date: string | null }

/** "15 Jul to 30 Aug 2026", and what else there is to say. `today`: "2026-12-23". */
export function tournamentNote({ status, start_date: from, end_date: to }: Dated, today: string): { dates: string | null; on: boolean } {
  const over = status === "completed" || status === "cancelled" || Boolean(to && to.slice(0, 10) < today);
  const dates = from && from === to ? shortDate(from) : dateRange(from, to);
  return { dates: [dates, status === "cancelled" ? "Cancelled" : null].filter(Boolean).join(" · ") || null, on: !over && (status === "ongoing" || Boolean(from && from.slice(0, 10) <= today)) };
}

// --- seasons -----------------------------------------------------------------

/** What to choose a season from; nothing for a club without. "Other" when something shown is in no season. */
export function seasonChoices(seasons: readonly (SeasonSpan & { name: string })[], items: readonly { season_id?: string | null; date?: string | null }[]): [string, string][] {
  if (!seasons.length) return [];
  const loose = items.some((i) => clubSeasonOf(i, seasons) === NO_SEASON);
  return [...seasons.map((s): [string, string] => [s.id, s.name]), ...(loose ? [[NO_SEASON, "Other"] as [string, string]] : [])];
}

/** "2026" for a new season, or the first year that is not taken. */
export function nextSeasonName(seasons: readonly { name: string }[], year: number): string {
  const taken = new Set(seasons.map((s) => s.name.trim()));
  let next = year;
  while (taken.has(String(next))) next++;
  return String(next);
}

// --- honours -----------------------------------------------------------------

export const HONOURS = [
  ["legend", "Club legend"],
  ["top_scorer", "Top run scorer"],
  ["top_wicket_taker", "Top wicket-taker"],
  ["champion", "Champion"],
  ["record", "Record"],
] as const;

export const honourWord = (kind: string): string => HONOURS.find(([k]) => k === kind)?.[1] ?? "Honour";

// --- making and changing one -------------------------------------------------

export const CLUB_KINDS = [
  ["community", "Community"],
  ["corporate", "Corporate"],
  ["school", "School"],
  ["professional", "Professional"],
] as const;

export interface ClubForm {
  name: string;
  short: string;
  place: string;
  kind: string;
  about: string;
  founded: string;
  email: string;
  phone: string;
  website: string;
  instagram: string;
  youtube: string;
  twitter: string;
}

interface Stored extends Reachable { name?: string; short_name?: string | null; club_type?: string | null; description?: string | null; founded_year?: number | null }

export const clubFormOf = (club: Stored = {}): ClubForm => ({
  name: club.name ?? "",
  short: club.short_name ?? "",
  place: club.location ?? "",
  kind: club.club_type ?? "community",
  about: club.description ?? "",
  founded: club.founded_year ? String(club.founded_year) : "",
  email: club.contact_email ?? "",
  phone: club.contact_phone ?? "",
  website: club.website_url ?? "",
  instagram: club.social_links?.instagram ?? "",
  youtube: club.social_links?.youtube ?? "",
  twitter: club.social_links?.twitter ?? "",
});

/** What is wrong, by field. A name still to be typed is not said to be wrong. */
export function clubProblems(form: ClubForm, thisYear: number): Partial<Record<keyof ClubForm, string>> {
  const problems: Partial<Record<keyof ClubForm, string>> = {};
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.email = "This is not an email address";
  const founded = form.founded.trim();
  if (founded && !(/^\d{4}$/.test(founded) && Number(founded) >= 1700 && Number(founded) <= thisYear)) problems.founded = `A year up to ${thisYear}`;
  return problems;
}

/** As the site's form sends it: all of it, since what is left out is emptied. */
export const clubFields = (form: ClubForm): Record<string, string> => ({
  name: form.name.trim(),
  short_name: form.short.trim(),
  location: form.place.trim(),
  description: form.about.trim(),
  contact_email: form.email.trim(),
  contact_phone: form.phone.trim(),
  website_url: form.website.trim(),
  club_type: form.kind || "community",
  founded_year: form.founded.trim(),
});

/** Those given, the other links a club may have kept. */
export function clubSocials(form: ClubForm, before: Record<string, string> | null | undefined): Record<string, string> {
  const all: Record<string, string> = { ...before, instagram: form.instagram.trim(), youtube: form.youtube.trim(), twitter: form.twitter.trim() };
  return Object.fromEntries(Object.entries(all).filter(([, link]) => link));
}

/** Which of the two things the server saves apart are not as they were. */
export function clubChanges(before: ClubForm, now: ClubForm): { fields: boolean; socials: boolean } {
  const differs = (keys: readonly (keyof ClubForm)[]) => keys.some((k) => now[k].trim() !== before[k]);
  return {
    fields: differs(["name", "short", "place", "kind", "about", "founded", "email", "phone", "website"]),
    socials: differs(["instagram", "youtube", "twitter"]),
  };
}

/** "12,480": a club's runs are read, not counted digit by digit. */
export const grouped = (n: number): string => n.toLocaleString("en-IN");
