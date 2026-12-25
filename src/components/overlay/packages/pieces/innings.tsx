"use client";

/** The cards of an innings: who made what, who bowled, how the wickets fell and the stands between them; and the innings of a match beside each other. */

import type { ReactNode } from "react";
import { formatFowOvers } from "~/lib/cricket";
import type { Innings, Match } from "~/lib/match-types";
import { ordinal, standDataOf } from "~/lib/stands";
import { surnameOf } from "~/lib/surname";
import type { LiveMatchState } from "../../types";
import { useParts, type CardProps, type StarMark, type TableColumn } from "../parts";
import {
  ballsPerOverOf, ballsText, battersOf, batterStar, battingMarks, bestOf, bowlerFigures, bowlersOf, bowlerStar, cardInningsLabel, chaseLine, economyText, endOf, extrasParts, howOutForms,
  inningsLeaders, inningsMark, isOpen, mainInnings, nameForms, overlayPhaseOf, oversSaid, oversText, oversWords, partnershipOf, personMark, scoreText, strikeRateText, superOverOf, teamForms, teamMarks,
  useCrease, yetToBat, type MatchSide,
} from "../shared";
import type { ElementBaseProps } from "../types";
import { Strap } from "./thirds";
import { breakOf, footOf, headOf, joined, known, otherSide, scoreNow, stakes, wordsOf, type Props } from "./words";

/** Two halves of a card beside each other; `left`: how much wider the left one is. */
export const Halves = ({ left = 1, children }: { left?: number; children: ReactNode }) => (
  <div style={{ display: "grid", gridTemplateColumns: `minmax(0, ${left}fr) minmax(0, 1fr)`, gap: "12px 48px", alignItems: "start" }}>{children}</div>
);

type Num = [id: string, label: string, says: string, width: number, narrow?: number];

/** Columns of numbers, narrower where two tables share a card. `about`: the one that matters. */
const numbers = (about: string, half: boolean | undefined, all: Num[]): TableColumn[] =>
  all.map(([id, label, says, width, narrow]) => ({ id, label, says, width: half ? narrow : width, align: "right", kind: id === about ? "figure" : "quiet" }));
const who = (label: string, share?: number): TableColumn => ({ id: "name", label, kind: "name", share });
const WICKET: TableColumn = { id: "wicket", label: "", says: "Wicket", kind: "quiet", width: 80 };

/** With a ball bowled, or a wide. */
const begun = (innings: Innings) => innings.total_balls > 0 || innings.total_runs > 0;

const totalOf = (innings: Innings, perOver: number) => ({
  value: scoreText(innings.total_runs, innings.total_wickets),
  note: [oversWords(innings.total_balls, perOver), innings.declared && "declared"].filter(Boolean).join(", "),
});

interface OfInnings {
  of: ElementBaseProps;
  innings: Innings;
}

/** A card about one innings: whose it is, what they made, and what is left to get. `side`: whose card it is, where it is not theirs. */
function InningsCard({ of, innings, what, side, ...card }: OfInnings & { what?: string; side?: MatchSide } & Pick<CardProps, "children" | "stars" | "size"> & { title?: string }) {
  const P = useParts();
  const { state, match } = of;
  const perOver = ballsPerOverOf(match);
  const bat = inningsMark(state, match, innings);
  const lead = side ?? bat;
  const open = isOpen(state, innings);
  const which = cardInningsLabel(innings.innings_number, state);
  const target = open && state.target_runs ? `Target ${state.target_runs}${state.dls_overs ? ` from ${oversSaid(state.dls_overs)}` : ""}` : null;
  return (
    <P.Card
      {...headOf(of)}
      label={`${lead.name}, ${(what ?? "Batting").toLowerCase()}`}
      side={lead.no}
      crest={lead}
      title={teamForms(lead.name, lead.code)}
      // Two innings a side, or a super over: which one it is.
      sub={what ? joined(what, (state.innings_per_side === 2 || innings.innings_number > 2) && which) : joined(which, target)}
      figure={begun(innings) ? { ...totalOf(innings, perOver), label: side && bat.code } : null}
      foot={footOf(
        known(
          ["Extras", begun(innings) ? innings.extras_total : null, { note: extrasParts(innings) }],
          ["Run rate", economyText(innings.total_runs, innings.total_balls, perOver)],
          ["Needed", open ? chaseLine(state, perOver)?.requiredRate?.toFixed(2) : null, { note: "an over" }],
        ),
        open ? stakes(state, match, !!side) : null,
      )}
      {...card}
    />
  );
}

function Batting({ of: { state, match }, innings, half }: OfInnings & { half?: boolean }) {
  const P = useParts();
  const side = inningsMark(state, match, innings);
  const open = isOpen(state, innings);
  const rows = battersOf(innings).map((b) => {
    const isIn = !b.is_out && b.dismissal_type !== "retired_hurt";
    return {
      id: b.id,
      side: side.no,
      tone: isIn ? ("now" as const) : undefined,
      mark: open && !!b.is_striker,
      person: open && isIn && !half ? personMark(match, b.user_id, b.user?.full_name, side.no) : null,
      cells: {
        name: nameForms(b.user?.full_name ?? "Batter"),
        how: howOutForms(match, innings, b),
        runs: b.runs_scored,
        balls: b.balls_faced,
        fours: b.fours,
        sixes: b.sixes,
        rate: strikeRateText(b.runs_scored, b.balls_faced),
      },
    };
  });
  // Three bat in a super over: nobody else waits.
  const superOver = innings.innings_number > 2 && state.innings_per_side !== 2;
  const waiting = superOver ? [] : yetToBat(match, innings, side.no);
  return (
    <div>
      <P.Table
        label={`${side.name} batting`}
        dense={half || rows.length > 9}
        columns={[
          who("Batter", half ? 1.4 : 1),
          { id: "how", label: "", says: "How out", kind: "text" },
          ...numbers("runs", half, [
            ["runs", "R", "Runs", 84, 60],
            ["balls", "B", "Balls", 76, 56],
            ["fours", "4s", "Fours", 60, 44],
            ["sixes", "6s", "Sixes", 60, 44],
            ["rate", "SR", "Strike rate", 110, 84],
          ]),
        ]}
        rows={rows}
      />
      {waiting.length > 0 && <P.Names label={open ? "Yet to bat" : "Did not bat"} names={waiting} />}
    </div>
  );
}

function Bowling({ of: { state, match }, innings, half }: OfInnings & { half?: boolean }) {
  const P = useParts();
  const perOver = ballsPerOverOf(match);
  const side = otherSide(state, inningsMark(state, match, innings));
  const rows = bowlersOf(innings).map((b) => ({
    id: b.id,
    side: side.no,
    tone: isOpen(state, innings) && b.is_current_bowler ? ("now" as const) : undefined,
    cells: {
      name: nameForms(b.user?.full_name ?? "Bowler"),
      overs: oversText(b.balls_bowled, perOver),
      maidens: b.maidens ?? 0,
      runs: b.runs_conceded,
      wickets: b.wickets_taken,
      economy: economyText(b.runs_conceded, b.balls_bowled, perOver),
    },
  }));
  return (
    <P.Table
      label={`${side.name} bowling`}
      dense={half || rows.length > 9}
      columns={[
        who("Bowler"),
        ...numbers("wickets", half, [
          ["overs", "O", "Overs", 110, 64],
          ["maidens", "M", "Maidens", 90, 40],
          ["runs", "R", "Runs", 90, 56],
          ["wickets", "W", "Wickets", 90, 44],
          ["economy", "Econ", "Economy", 130, 84],
        ]),
      ]}
      rows={rows}
    />
  );
}

/** Only those who have a name. */
const named = (stars: StarMark[]) => stars.filter((s) => s.person.name);

export function Scorecard({ innings, full, ...of }: Props<"scorecard">) {
  const { state, match } = of;
  if (full) {
    return (
      <InningsCard of={of} innings={innings} size="wide">
        <Halves left={1.6}>
          <Batting of={of} innings={innings} half />
          <Bowling of={of} innings={innings} half />
        </Halves>
      </InningsCard>
    );
  }
  // The two at the crease, the better one first; of an innings that is over the one who made the most.
  const made = battersOf(innings).filter((b) => b.runs_scored > 0).sort((a, b) => b.runs_scored - a.runs_scored);
  const still = isOpen(state, innings) ? made.filter((b) => !b.is_out && b.is_current_batsman) : [];
  return (
    <InningsCard of={of} innings={innings} stars={named((still.length ? still : made.slice(0, 1)).map((b) => batterStar(match, b)))}>
      <Batting of={of} innings={innings} />
    </InningsCard>
  );
}

export function BowlingCard({ innings, ...of }: Props<"bowlingCard">) {
  const { state, match } = of;
  if (!begun(innings)) return null;
  const best = inningsLeaders(innings, 1, 1).bowlers.filter((b) => b.wickets_taken > 0);
  return (
    <InningsCard of={of} innings={innings} what="Bowling" side={otherSide(state, inningsMark(state, match, innings))} stars={named(best.map((b) => bowlerStar(match, b, ballsPerOverOf(match))))}>
      <Bowling of={of} innings={innings} />
    </InningsCard>
  );
}

export function FallOfWickets({ innings, ...of }: Props<"fallOfWickets">) {
  const P = useParts();
  const { state, match } = of;
  const side = inningsMark(state, match, innings).no;
  const rows = [...(innings.fall_of_wickets ?? [])]
    .sort((a, b) => a.wicket_number - b.wicket_number)
    .map((f) => {
      const b = innings.batting_performances?.find((x) => x.user_id === f.batsman_out_id);
      return {
        id: f.id,
        side,
        cells: {
          wicket: ordinal(f.wicket_number),
          score: scoreText(f.runs_at_fall, f.wicket_number),
          name: nameForms(b?.user?.full_name ?? f.batsman?.full_name ?? "Batter"),
          made: b && `${b.runs_scored} from ${ballsText(b.balls_faced)}`,
          over: formatFowOvers(f.overs_at_fall, ballsPerOverOf(match)),
          stand: innings.partnerships?.find((x) => x.wicket_number === f.wicket_number)?.runs,
        },
      };
    });
  if (!rows.length) return null;
  return (
    <InningsCard of={of} innings={innings} what="Fall of wickets">
      <P.Table
        label="Fall of wickets"
        dense={rows.length > 9}
        columns={[
          WICKET,
          ...numbers("score", false, [["score", "Score", "Score", 130]]),
          who("Out"),
          { id: "made", label: "Made", kind: "text", width: 240 },
          ...numbers("", false, [["over", "Over", "Over", 110], ["stand", "Stand", "Partnership", 130]]),
        ]}
        rows={rows}
      />
    </InningsCard>
  );
}

/** Every stand of an innings, the one that goes on too; null where the data has only one. */
function Stands({ of, innings }: OfInnings) {
  const P = useParts();
  const side = inningsMark(of.state, of.match, innings).no;
  const rows = standDataOf(innings, true).map((s) => {
    const made = (short: (name: string) => string) => s.names.map((name, i) => [short(name), s.shares?.[i]!.runs].join(" ").trim()).join(", ");
    return {
      id: s.key,
      side,
      tone: s.live ? ("now" as const) : s.best ? ("best" as const) : undefined,
      cells: { wicket: ordinal(s.wicket), name: [made((name) => name), made(surnameOf)], runs: s.runs, balls: s.balls },
    };
  });
  return (
    <InningsCard of={of} innings={innings} what="Partnerships">
      <P.Table
        label="Partnerships"
        dense={rows.length > 9}
        columns={[WICKET, who("Batters"), ...numbers("runs", false, [["runs", "Runs", "Runs", 120], ["balls", "Balls", "Balls", 120]])]}
        rows={rows}
      />
    </InningsCard>
  );
}

/** The stand now: who, for which wicket, and what each made of it, where the innings knows it (it may be some balls behind the live row). */
function useStand(state: LiveMatchState, match: Match | null) {
  const crease = useCrease(state, match);
  const now = partnershipOf(state, match?.innings, ballsPerOverOf(match));
  if (!now || !crease[0] || !crease[1]) return null;
  const { no } = battingMarks(state).bat;
  const parts = crease.map((b) => now.batters.find((x) => x.id === b!.id) ?? now.batters[0]);
  const made = parts[0]!.runs! + parts[1]!.runs!;
  const share = (i: 0 | 1) => ({ label: surnameOf(crease[i]!.name), value: `${parts[i]!.runs} (${parts[i]!.balls})`, side: no });
  const fresh = now.split && made > 0 && parts[0]!.balls! + parts[1]!.balls! >= now.balls;
  return {
    people: crease.map((b) => personMark(match, b!.id, b!.name, no)),
    title: [crease.map((b) => b!.name).join(" and "), crease.map((b) => surnameOf(b!.name)).join(" and ")],
    wicket: `${ordinal((state.total_wickets ?? 0) + 1)} wicket partnership`,
    made: now.balls > 0 || now.runs > 0 ? { value: String(now.runs), note: ballsText(now.balls) } : null,
    rate: now.runRate?.toFixed(2),
    share: fresh ? { part: (100 * parts[0]!.runs!) / made, left: share(0), right: share(1) } : null,
  };
}

export function Partnership({ variant, strap, ...of }: Props<"partnership">) {
  const P = useParts();
  const { state, match, layout } = of;
  const stand = useStand(state, match);
  if (!stand) return null;
  const { bat } = battingMarks(state);
  if (variant === "strap") {
    return (
      <Strap label="Partnership" layout={layout} side={bat.no} crest={bat} strap={strap} badge={stand.wicket} above={null} title={stand.title} figure={wordsOf(strap).line ? null : stand.made}>
        {stand.share && <P.Share {...stand.share} />}
      </Strap>
    );
  }
  const innings = match?.innings?.find((i) => i.innings_number === state.innings_number);
  if (variant === "split" && innings && standDataOf(innings, true).length > 1) return <Stands of={of} innings={innings} />;
  return (
    <P.Card
      {...headOf(of)}
      label="Partnership"
      side={bat.no}
      size="slim"
      title={stand.title}
      sub={stand.wicket}
      figure={stand.made}
      foot={footOf(known(["Run rate", stand.rate], ["Score", scoreNow(state, match)?.value]), stakes(state, match))}
    >
      <Halves>
        {stand.people.map((person, i) => (
          <div key={i} style={{ display: "grid", justifyItems: "center" }}>
            <P.Portrait person={person} width={300} height={300} />
          </div>
        ))}
      </Halves>
      {stand.share && <P.Share {...stand.share} size="card" />}
    </P.Card>
  );
}

/** The best of an innings beside each other: who made the runs, who took the wickets. */
function Leaders({ of: { state, match }, innings, most }: OfInnings & { most: number }) {
  const P = useParts();
  const bat = inningsMark(state, match, innings);
  const bowl = otherSide(state, bat);
  const { batters, bowlers } = inningsLeaders(innings, most, most);
  const runs = batters.map((b) => ({ id: b.id, name: nameForms(b.user?.full_name ?? "Batter"), figure: `${b.runs_scored}${b.is_out ? "" : "*"}`, note: String(b.balls_faced) }));
  const wickets = bowlers.map((b) => ({ id: b.id, name: nameForms(b.user?.full_name ?? "Bowler"), figure: bowlerFigures(b.wickets_taken, b.runs_conceded), note: oversText(b.balls_bowled, ballsPerOverOf(match)) }));
  return (
    <Halves>
      <P.People label={`${bat.name}, most runs`} side={bat.no} people={runs} />
      <P.People label={`${bowl.name}, most wickets`} side={bowl.no} people={wickets} />
    </Halves>
  );
}

/** The player of the match, or who did most in these innings. */
export function starsOf(state: LiveMatchState, match: Match | null, innings: readonly Innings[]): StarMark[] {
  const award = overlayPhaseOf(state) === "done" ? match?.player_of_the_match : null;
  const theirs = <T extends { user_id: string }>(rows: T[] | undefined) => rows?.filter((r) => !award || r.user_id === award.id);
  const rows = innings.map((i) => ({ ...i, batting_performances: theirs(i.batting_performances), bowling_performances: theirs(i.bowling_performances) }));
  const star = bestOf(match, rows, ballsPerOverOf(match));
  return star ? [{ ...star, label: award && "Player of the match" }] : [];
}

export function MatchSummary({ innings, ...of }: Props<"matchSummary">) {
  const P = useParts();
  const { state, match } = of;
  const all = mainInnings(state, innings).filter((i) => i.total_balls > 0 || i.is_completed);
  if (!all.length) return null;
  const done = overlayPhaseOf(state) === "done";
  const { result, why } = endOf(state);
  // Four innings of a Test, two by two.
  const many = all.length > 2;
  const Grid = many ? Halves : "div";
  return (
    <P.Card
      {...headOf(of)}
      label="Match summary"
      side={null}
      title={done ? result : "Match summary"}
      sub={done ? why : null}
      size="wide"
      stars={starsOf(state, match, all)}
      foot={footOf(teamMarks(state).flatMap((t) => known([`${t.code} super over`, superOverOf(state, match, t.no)])), stakes(state, match, true))}
    >
      <Grid>
        {all.map((i) => {
          const side = inningsMark(state, match, i);
          return (
            <div key={i.id}>
              <P.Banner side={side.no} crest={side} text={teamForms(side.name, side.code)} figure={totalOf(i, ballsPerOverOf(match))} />
              <Leaders of={of} innings={i} most={many ? 2 : 3} />
            </div>
          );
        })}
      </Grid>
    </P.Card>
  );
}

export function InningsBreak({ innings, ...of }: Props<"inningsBreak">) {
  const P = useParts();
  const { state, match } = of;
  const over = breakOf(state, match, innings);
  if (!over) return null;
  return (
    <InningsCard of={of} innings={over.innings} what="Innings break" stars={starsOf(state, match, [over.innings])}>
      {over.need && <P.Banner side={otherSide(state, over.side).no} text={over.need} />}
      <Leaders of={of} innings={over.innings} most={3} />
    </InningsCard>
  );
}
