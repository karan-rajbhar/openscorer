/**
 * Pure derivations for schema stage 3, shared by the app (TypeScript
 * imports this file), the migration (scripts/migrate-stage3.mjs) and the
 * seed transform, so all three write identical documents.
 *
 * - Search keys: `name_lower` (or `title_lower`) for ordering and
 *   `search_prefixes`, an array of lower-cased word prefixes, prefixes of
 *   the whole text and 3-letter pieces (trigrams) of each word, queried
 *   with one `array-contains`.
 * - Team rosters: `teams.roster`, the team's `team_players` documents with
 *   a display snapshot of each player (`user`).
 * - Innings summaries: `matches.innings_summary`, the score line of each
 *   innings for match lists and the points table.
 */

/** @typedef {{ id: string } & Record<string, any>} Doc */

/** Shortest prefix stored (queries need at least this many characters). */
export const MIN_PREFIX = 2;
/** Longest per-word prefix stored; longer queries are checked in memory. */
export const MAX_WORD_PREFIX = 24;
/** Longest whole-text prefix stored. */
export const MAX_PHRASE_PREFIX = 48;
/**
 * Length of the in-word pieces stored for mid-word search ("ohn" finds
 * "John"). Every 3-letter window of each word (its first 24 characters) is
 * stored, so a word of n letters adds at most n - 3 tokens beyond its
 * prefixes. Longer mid-word queries look up their first trigram and are
 * confirmed in memory ({@link matchesSearch}).
 */
export const INFIX_LEN = 3;

/**
 * Lower case, accents removed, anything but letters / digits / `_`
 * becomes a single space. Letters of every script count; the accents
 * removed are the generic combining diacritics (U+0300 to U+036F: "José"
 * is "jose"), while the marks a script spells its words with, such as
 * Devanagari vowel signs and the virama, stay.
 * @param {unknown} text
 * @returns {string}
 */
export function normalizeText(text) {
  if (typeof text !== "string") return "";
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}_]+/gu, " ")
    .trim();
}

/** Words of respect that are not part of a name ("Sandeep sir"). */
export const NAME_EXTRAS = new Set([
  "sir",
  "bhai",
  "ji",
  "da",
  "dada",
  "bhau",
  "saheb",
  "sahab",
  "anna",
  "mr",
  "dr",
]);

/**
 * How a word sounds: common spellings folded (ee/i, oo/u, aa/a, w/v, sh/s,
 * ph/f) and doubled letters single, so "sandeep" and "sandip" are both
 * "sandip" and "aakash" and "akash" "akas". One rule for the search's
 * sound tokens and for `nameSoundKey` on screen.
 * @param {string} word a normalized word ({@link normalizeText})
 * @returns {string}
 */
export function soundKey(word) {
  return word
    .replace(/ee|ii/g, "i")
    .replace(/oo/g, "u")
    .replace(/aa/g, "a")
    .replace(/w/g, "v")
    .replace(/sh/g, "s")
    .replace(/ph/g, "f")
    .replace(/(.)\1+/g, "$1");
}

/** Shortest word that gets a sound token (shorter ones match too much). */
export const MIN_SOUND_WORD = 3;

/**
 * The sound keys of the words of `text` that are part of a name (no
 * honorifics, at least {@link MIN_SOUND_WORD} letters).
 * @param {unknown} text
 * @returns {string[]}
 */
export function soundKeysOf(text) {
  return normalizeText(text)
    .split(" ")
    .filter((w) => w.length >= MIN_SOUND_WORD && !NAME_EXTRAS.has(w))
    .map(soundKey);
}

/**
 * The stored token of a sound key: `~` + the key. Typed queries never hold
 * a `~` ({@link normalizeText} drops it), so only a sound lookup finds it.
 * @param {string} key
 */
export function soundToken(key) {
  return `~${key}`;
}

/**
 * Whether every name word typed sounds like a word of one of `texts`
 * ("Sandip sir" and "Sandeep sir"): the check after a sound lookup.
 * @param {unknown} query
 * @param {unknown[]} texts
 */
export function soundsLike(query, texts) {
  const typed = soundKeysOf(query);
  if (typed.length === 0) return false;
  return texts.some((t) => {
    const keys = new Set(soundKeysOf(t));
    return typed.every((k) => keys.has(k));
  });
}

/**
 * Word prefixes (2..24 chars) of `text`, the trigrams inside each word (so
 * "ohn" finds "John"), plus prefixes of the whole text longer than its
 * first word (so "john sm" finds "John Smith"), and a sound token per name
 * word ("~sandip" for "Sandeep") for spelling variants.
 * @param {unknown} text
 * @param {Set<string>} out
 */
function addPrefixes(text, out) {
  const norm = normalizeText(text);
  if (!norm) return;
  const words = norm.split(" ");
  for (const word of words) {
    const max = Math.min(word.length, MAX_WORD_PREFIX);
    for (let n = MIN_PREFIX; n <= max; n += 1) out.add(word.slice(0, n));
    // Trigrams after the first (which is already the 3-letter prefix).
    for (let i = 1; i + INFIX_LEN <= max; i += 1) {
      out.add(word.slice(i, i + INFIX_LEN));
    }
  }
  for (const key of soundKeysOf(norm)) out.add(soundToken(key));
  if (words.length > 1) {
    const max = Math.min(norm.length, MAX_PHRASE_PREFIX);
    for (let n = (words[0] ?? "").length + 2; n <= max; n += 1) {
      const prefix = norm.slice(0, n);
      if (!prefix.endsWith(" ")) out.add(prefix);
    }
  }
}

/**
 * Sorted, de-duplicated search prefixes of the given texts.
 * @param {unknown[]} texts
 * @returns {string[]}
 */
export function searchPrefixes(texts) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const t of texts) addPrefixes(t, out);
  return Array.from(out).sort();
}

/**
 * The search key a query string is matched with (`array-contains`), or
 * null when it is too short. Long queries are truncated to what is stored;
 * callers then confirm matches with {@link matchesSearch}.
 * @param {unknown} query
 * @returns {string | null}
 */
export function searchKey(query) {
  const norm = normalizeText(query);
  if (norm.length < MIN_PREFIX) return null;
  const max = norm.includes(" ") ? MAX_PHRASE_PREFIX : MAX_WORD_PREFIX;
  return norm.slice(0, max).trimEnd();
}

/**
 * Whether a query is matched inside words too (one word of at least
 * {@link INFIX_LEN} characters), not only at word starts.
 * @param {unknown} query
 */
export function isInfixQuery(query) {
  const q = normalizeText(query);
  return q.length >= INFIX_LEN && !q.includes(" ");
}

/**
 * Whether `texts` match `query` the way the stored keys do (the whole text
 * or a word starts with it, or, for a one-word query of 3+ characters, a
 * word contains it), without the length caps.
 * @param {unknown} query
 * @param {unknown[]} texts
 */
export function matchesSearch(query, texts) {
  const q = normalizeText(query);
  if (!q) return false;
  const infix = isInfixQuery(q);
  return texts.some((t) => {
    const norm = normalizeText(t);
    if (!norm) return false;
    if (norm.startsWith(q)) return true;
    if (q.includes(" ")) return false;
    return norm
      .split(" ")
      .some((w) => w.startsWith(q) || (infix && w.includes(q)));
  });
}

/**
 * Whether every typed word starts a word of one of `texts`, in any order
 * and with other words between: "rahul sharma" and "sharma r" both match
 * "Rahul Kumar Sharma". No stored key holds such a phrase, so these are
 * looked up by one word and confirmed here (`prefixSearch`).
 * @param {unknown} query
 * @param {unknown[]} texts
 */
export function matchesEveryWord(query, texts) {
  const typed = normalizeText(query).split(" ").filter(Boolean);
  if (typed.length === 0) return false;
  return texts.some((t) => {
    const words = normalizeText(t).split(" ");
    return typed.every((q) => words.some((w) => w.startsWith(q)));
  });
}

/**
 * Collections with search keys: the source fields and the sort field.
 * Users also match on their @username.
 * @type {Record<string, { sources: string[]; sort: string; from: string }>}
 */
export const SEARCH_FIELDS = {
  users: {
    sources: ["full_name", "username"],
    sort: "name_lower",
    from: "full_name",
  },
  teams: { sources: ["name", "short_name"], sort: "name_lower", from: "name" },
  clubs: { sources: ["name", "short_name"], sort: "name_lower", from: "name" },
  tournaments: { sources: ["name"], sort: "name_lower", from: "name" },
  matches: { sources: ["title"], sort: "title_lower", from: "title" },
};

/**
 * The derived search fields of a document (`{ name_lower, search_prefixes }`
 * or `{ title_lower, search_prefixes }`), or null for other collections and
 * for somebody who deleted their account: no search or list finds them.
 * @param {string} table
 * @param {Record<string, any>} doc
 * @returns {Record<string, unknown> | null}
 */
export function searchFieldsOf(table, doc) {
  const spec = SEARCH_FIELDS[table];
  if (!spec || doc.is_former === true) return null;
  return {
    [spec.sort]: normalizeText(doc[spec.from]),
    search_prefixes: searchPrefixes(spec.sources.map((f) => doc[f])),
  };
}

// ---------------------------------------------------------------------------
// Team rosters
// ---------------------------------------------------------------------------

/** User fields copied into roster entries (what pages select). */
export const ROSTER_USER_FIELDS = /** @type {const} */ ([
  "id",
  "full_name",
  "avatar_url",
  "username",
]);

/**
 * @param {Record<string, any> | null | undefined} user
 * @returns {Record<string, unknown> | null}
 */
export function userSnapshot(user) {
  if (!user) return null;
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const f of ROSTER_USER_FIELDS) out[f] = user[f] ?? null;
  return out;
}

/**
 * `teams.roster`: the team's `team_players` documents (every field, in id
 * order) each with `user`, a snapshot of the player's public profile.
 * @param {Doc[]} teamPlayers the team's team_players documents
 * @param {Map<string, Record<string, any>>} usersById
 * @returns {Record<string, unknown>[]}
 */
export function rosterOf(teamPlayers, usersById) {
  return [...teamPlayers]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((tp) => {
      /** @type {Record<string, unknown>} */
      const entry = {};
      for (const [k, v] of Object.entries(tp)) {
        if (k !== "user") entry[k] = v === undefined ? null : v;
      }
      entry.user = userSnapshot(
        typeof tp.user_id === "string" ? usersById.get(tp.user_id) : null,
      );
      return entry;
    });
}

// ---------------------------------------------------------------------------
// Match parent snapshots
// ---------------------------------------------------------------------------

/**
 * Display copies of a match's tournament and club stored on the match
 * (`tournament_snapshot`, `club_snapshot`).
 */
export const MATCH_PARENT_SNAPSHOTS = /** @type {const} */ ([
  {
    local: "tournament_id",
    field: "tournament_snapshot",
    table: "tournaments",
    columns: ["id", "name", "tournament_format", "venue"],
  },
  {
    local: "club_id",
    field: "club_snapshot",
    table: "clubs",
    columns: ["id", "name", "short_name"],
  },
]);

/**
 * @param {Record<string, any> | null | undefined} doc
 * @param {readonly string[]} columns
 * @returns {Record<string, unknown> | null}
 */
export function pickSnapshot(doc, columns) {
  if (!doc) return null;
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const c of columns) out[c] = doc[c] ?? null;
  return out;
}

// ---------------------------------------------------------------------------
// Innings summaries
// ---------------------------------------------------------------------------

/** Innings fields copied into `matches.innings_summary`. */
export const INNINGS_SUMMARY_FIELDS = /** @type {const} */ ([
  "id",
  "team_id",
  "innings_number",
  "total_runs",
  "total_wickets",
  "total_overs",
  "total_balls",
  "extras_total",
  "is_completed",
  "target_runs",
]);

/**
 * Flags a summary entry carries only when true (a two-innings match's
 * declaration or follow-on, a side all out with its last batter alone), so
 * other matches' summaries stay as they were.
 */
export const INNINGS_SUMMARY_FLAGS = /** @type {const} */ ([
  "declared",
  "follow_on",
  "all_out",
]);

/**
 * @param {Record<string, any>} innings
 * @returns {Record<string, unknown>}
 */
export function inningsSummaryEntry(innings) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const f of INNINGS_SUMMARY_FIELDS) out[f] = innings[f] ?? null;
  // A declaration or a follow-on (two-innings matches) only when it
  // happened, so the summaries of every other match stay as they were.
  if (innings.declared === true) out.declared = true;
  if (innings.follow_on === true) out.follow_on = true;
  // Whoever batted on alone is out: that is the side, however few they were.
  const alone = innings.lone_batter_id;
  /** @type {Record<string, any>[]} */
  const batting = innings.batting ?? [];
  if (alone && batting.some((b) => b.user_id === alone && b.is_out))
    out.all_out = true;
  return out;
}

/**
 * A match's innings summary, ordered by innings number then id.
 * @param {Record<string, any>[]} innings
 * @returns {Record<string, unknown>[]}
 */
export function inningsSummaryOf(innings) {
  return [...innings]
    .sort(
      (a, b) =>
        (a.innings_number ?? 0) - (b.innings_number ?? 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map(inningsSummaryEntry);
}

/**
 * @param {unknown} value
 * @returns {value is "both" | "team1" | "team2"}
 */
export function isClubSide(value) {
  return value === "both" || value === "team1" || value === "team2";
}

/**
 * The team ids whose players count for the match's club (`club_side`), or
 * null when both sides do (also when unset: older matches have none).
 * @param {Record<string, any>} match `club_side`, `team1_id`, `team2_id`
 * @returns {string[] | null}
 */
export function clubTeamIdsOf(match) {
  if (match.club_side === "team1" && match.team1_id) return [match.team1_id];
  if (match.club_side === "team2" && match.team2_id) return [match.team2_id];
  return null;
}

/**
 * Match fields derived from its innings summary, written with it, so a
 * club's milestones are aggregations (count / sum / top innings) instead
 * of reading every match: the runs of the innings the club batted, the
 * wickets of those it bowled and its highest innings (the first of equal
 * ones, in innings order). `clubTeamIds` from {@link clubTeamIdsOf}; null:
 * both sides are the club's (every innings counts both ways).
 * @param {Record<string, any>[] | null | undefined} entries
 * @param {readonly string[] | null} [clubTeamIds]
 */
export function summaryTotalsOf(entries, clubTeamIds = null) {
  let runs = 0;
  let wickets = 0;
  /** @type {{ runs: number, wickets: number, overs: number, team_id: string | null } | null} */
  let best = null;
  for (const e of entries ?? []) {
    const line = {
      runs: count(e.total_runs),
      wickets: count(e.total_wickets),
      overs: count(e.total_overs),
      team_id: typeof e.team_id === "string" ? e.team_id : null,
    };
    const clubBatted =
      !clubTeamIds || (!!line.team_id && clubTeamIds.includes(line.team_id));
    const clubBowled =
      !clubTeamIds || (!!line.team_id && !clubTeamIds.includes(line.team_id));
    if (clubBowled) wickets += line.wickets;
    if (!clubBatted) continue;
    runs += line.runs;
    if (!best || line.runs > best.runs) best = line;
  }
  return {
    summary_runs: runs,
    summary_wickets: wickets,
    best_innings: best,
    best_innings_runs: best ? best.runs : null,
  };
}

/** @param {unknown} value a stored figure (0 when missing) */
function count(value) {
  return Number(value) || 0;
}

/** The fields {@link summaryTotalsOf} writes on a match. */
export const SUMMARY_TOTAL_FIELDS = /** @type {const} */ ([
  "summary_runs",
  "summary_wickets",
  "best_innings",
  "best_innings_runs",
]);

/** @param {unknown} value */
export function canonicalJson(value) {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of Object.keys(v).sort())
        out[k] = v[k] === undefined ? null : v[k];
      return out;
    }
    return v;
  });
}
