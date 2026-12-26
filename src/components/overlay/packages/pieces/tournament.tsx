"use client";

/** The cards of what is around the match: the table, the leaders, the next match, the sponsors. */

import { useSyncExternalStore } from "react";
import { CARD_BODY, useParts, type TableColumn, type TeamMark } from "../parts";
import { nameForms, personMark, playerTeamOf, teamCode, teamForms, teamMarks, wallColumns } from "../shared";
import type { LiveMatchState } from "../../types";
import { footOf, headOf, joined, type Props } from "./words";

/** The table's rows on a card at the most. */
const ROWS = 10;

/** A side by its name: today's with their colours and crest, any other without. */
function sideOf(state: LiveMatchState, name: string, code?: string | null, logo?: string | null): TeamMark {
  return teamMarks(state).find((t) => t.name === name) ?? { no: null, name, code: teamCode(code, name), logo: logo ?? null };
}

export function PointsTable(p: Props<"pointsTable">) {
  const P = useParts();
  const all = (p.table?.rows ?? []).map((row, i) => ({ ...row, no: i + 1 }));
  if (!all.length) return null;
  // The first ten, and today's sides wherever they stand.
  const below = all.slice(ROWS).filter((r) => r.highlight).length;
  const rows = all.filter((r, i) => r.highlight || i < ROWS - below);
  const some = (key: "tied" | "noResult") => rows.some((r) => r[key]);
  const count = (id: string, label: string, says: string, width = 76): TableColumn => ({ id, label, says, kind: "quiet", width, align: "right" });
  const event = p.state.tournament_name;
  return (
    <P.Card {...headOf(p)} eyebrow={event} label="Points table" side={null} title="Points table" sub={p.table.title === event || p.table.title === "Points table" ? null : p.table.title}>
      <P.Table
        label="Points table"
        dense={rows.length > 7}
        columns={[
          { ...count("no", "", "Place", 60), align: "center" },
          { id: "name", label: "Team", kind: "name" },
          count("played", "P", "Played"),
          count("won", "W", "Won"),
          count("lost", "L", "Lost"),
          ...(some("tied") ? [count("tied", "T", "Tied")] : []),
          ...(some("noResult") ? [count("noResult", "NR", "No result")] : []),
          count("rate", "NRR", "Net run rate", 130),
          { ...count("points", "Pts", "Points", 90), kind: "figure" },
        ]}
        rows={rows.map((r) => {
          const side = sideOf(p.state, r.team, r.short);
          const rate = r.nrr?.toFixed(3);
          return {
            id: `${r.no}`,
            side: side.no,
            tone: r.highlight ? "now" : undefined,
            crest: side,
            cells: { no: r.no, name: teamForms(r.team, side.code), played: r.played, won: r.won, lost: r.lost, tied: r.tied ?? 0, noResult: r.noResult ?? 0, rate: rate && Number(rate) > 0 ? `+${rate}` : rate, points: r.points },
          };
        })}
      />
    </P.Card>
  );
}

export function Leaderboard(p: Props<"leaderboard">) {
  const P = useParts();
  const { state, match, board } = p;
  const rows = board?.rows ?? [];
  const [first] = rows;
  if (!first) return null;
  const teams = rows.some((r) => r.team);
  return (
    <P.Card
      {...headOf(p)}
      eyebrow={state.tournament_name}
      label={board.title}
      side={null}
      title={board.title}
      stars={[{ person: personMark(match, first.playerId, first.name, sideOf(state, first.team ?? "").no ?? undefined), value: String(first.value), note: first.detail }]}
    >
      <P.Table
        label={board.title}
        columns={[
          { id: "no", label: "", says: "Place", kind: "quiet", width: 60, align: "center" },
          { id: "name", label: "Player", kind: "name" },
          ...(teams ? [{ id: "team", label: "Team", kind: "text" } satisfies TableColumn] : []),
          { id: "value", label: board.metric, kind: "figure", width: 130, align: "right" },
        ]}
        rows={rows.map((r, i) => {
          const side = r.team ? sideOf(state, r.team) : null;
          return { id: `${i}`, side: side?.no ?? playerTeamOf(match, r.playerId), tone: i ? undefined : "best", cells: { no: i + 1, name: nameForms(r.name), team: side && teamForms(side.name, side.code), value: r.value } };
        })}
      />
    </P.Card>
  );
}

function whenText(iso: string | null | undefined): string | null {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return null;
  const day = at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const time = at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${day}, ${time.replace(":", ".").replace(/\s/g, "")}`;
}

const never = () => () => undefined;

/** "Sunday 1 November, 9.30am" where the stream is made: the server does not know where that is. */
const useWhen = (iso: string | null | undefined) => useSyncExternalStore(never, () => whenText(iso), () => null);

export function NextFixture(p: Props<"nextFixture">) {
  const P = useParts();
  const { state, fixture } = p;
  const when = useWhen(fixture?.startsAt);
  if (!fixture) return null;
  return (
    <P.Card {...headOf(p)} eyebrow={joined(state.tournament_name, fixture.round)} label="Next match" side={null} title={fixture.title || "Next match"} foot={footOf([], fixture.venue)}>
      <P.Versus left={{ team: sideOf(state, fixture.team1, fixture.team1Short, fixture.team1Logo) }} right={{ team: sideOf(state, fixture.team2, fixture.team2Short, fixture.team2Logo) }} />
      {when && <P.Banner text={when} />}
    </P.Card>
  );
}

export function SponsorWall({ state, sponsors }: Props<"sponsorWall">) {
  const P = useParts();
  if (!sponsors.length) return null;
  const title = sponsors.length === 1 ? "Our sponsor" : "Our sponsors";
  const columns = wallColumns(sponsors.length);
  const rows = Math.ceil(sponsors.length / columns);
  const gap = 32;
  // One alone is no wider than one of two.
  const width = (CARD_BODY.wide - gap * (Math.max(2, columns) - 1)) / Math.max(2, columns);
  return (
    <P.Card label={title} side={null} eyebrow={state.tournament_name} title={title} size="wide">
      <div style={{ display: "flex", flexWrap: "wrap", gap, justifyContent: "center" }}>
        {sponsors.map((s) => (
          <P.Sponsor key={s.id} sponsor={s} width={width} height={Math.min(260, (CARD_BODY.height - gap * (rows - 1)) / rows)} />
        ))}
      </div>
    </P.Card>
  );
}
