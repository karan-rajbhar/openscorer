"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { BallChip, KeypadButton, OverStrip } from "~/components/ds/ball";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { ChartLegend, OverBarsChart, WormChart } from "~/components/ds/charts";
import { MatchCard } from "~/components/ds/match-card";
import { PartnershipList } from "~/components/ds/partnership";
import { PhotoCropper } from "~/components/ds/photo-cropper";
import { PlayerAwardCard, PlayerAwardRow } from "~/components/ds/player-award";
import { PlayerHeader } from "~/components/ds/player-header";
import { MatchNote, ScoreLine } from "~/components/ds/score";
import {
  BattingCard,
  BestFigures,
  BowlingCard,
  CreaseTable,
  FallOfWickets,
} from "~/components/ds/scorecard";
import { ScreenWash, Sheet } from "~/components/ds/screen";
import { ShareMenu } from "~/components/ds/share-menu";
import { PointsTable } from "~/components/ds/standings";
import { PinnedTabs, Tabs, TabsContent } from "~/components/ds/tabs";
import { middleCrop } from "~/lib/photo-crop";
import { Caption, DocSection, Specimen } from "../_components/doc";
import {
  FixtureHero,
  LiveCarousel,
  MATCH_SHARE_ITEMS,
  MatchPageTop,
  ProfileSheet,
  ResultHero,
  UpcomingGroup,
} from "../_components/examples";
import {
  BATTING,
  BATTING_DETAIL,
  BOWLING,
  CREASE,
  FALL_OF_WICKETS,
  LAST_OVER,
  LIVE,
  LIVE_MATCH_TABS,
  PLAYER,
  RESULT,
  RESULT_AWARD,
  RESULT_INNINGS,
  SAMPLE_LOGO,
  SAMPLE_PHOTO,
  STANDINGS,
  TEAMS,
  THIS_OVER,
} from "../_components/sample";

const SIZES = ["xs", "sm", "md", "lg", "xl"] as const;

function Identity() {
  return (
    <Specimen
      title="Team crests and avatars"
      usage="Round. An uploaded logo is shown as it is, like Scoreline's crests; without one, the short code (teams) or initials (people) on a tint picked from the name, so it stays the same everywhere."
      bodyClassName="space-y-5"
    >
      <div className="flex flex-wrap items-end gap-4">
        {SIZES.map((s) => (
          <div key={s} className="flex flex-col items-center gap-1.5">
            <TeamCrest {...TEAMS.riverside} size={s} />
            <span className="font-mono text-xs text-muted-foreground">
              {s}
            </span>
          </div>
        ))}
        <TeamCrest {...TEAMS.hilltop} size="lg" />
        <TeamCrest {...TEAMS.oldTown} size="lg" />
        <TeamCrest name="Central CC" logoUrl={SAMPLE_LOGO} size="lg" />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        {SIZES.map((s) => (
          <Avatar key={s} name="Arjun Mehta" size={s} />
        ))}
        <Avatar name="Kabir Shah" size="lg" />
        <Avatar name="Imran Qureshi" size="lg" />
      </div>
      <Caption>
        TeamCrest · Avatar size: xs 24 · sm 32 · md 40 · lg 56 · xl 80
      </Caption>
    </Specimen>
  );
}

function PhotoPosition() {
  const [crop, setCrop] = useState(() => middleCrop(SAMPLE_PHOTO));
  return (
    <Specimen
      id="photo-position"
      title="Positioning a photo"
      usage="Every photo of a player or a team is positioned before it is saved. The picture moves under a fixed circle: drag, pinch or the wheel, a tap on a face to centre it, the slider, or the arrow, plus and minus keys. What is saved is the square around the circle, so the places others see it are shown under it as it moves: a player's round in the app and in the auction's taller frame; a team's round on its page and in lists, and square on the auction's screen. A team's may be zoomed out until all of a wide logo shows."
    >
      <PhotoCropper
        image={SAMPLE_PHOTO}
        crop={crop}
        onChange={setCrop}
        className="mx-auto max-w-sm"
      />
    </Specimen>
  );
}

function Headers() {
  return (
    <Specimen
      title="Match header"
      usage="Scoreline's match card for cricket: crests either side with one short line under each name; in the middle the status chip over the one figure that matters now (the batting side's score, or the start time). A white card at the top of the page. Live matches swipe sideways; the dots show how many."
      bodyClassName="grid gap-6 p-0 sm:p-0 xl:grid-cols-2"
    >
      <ScreenWash className="overflow-hidden rounded-xl p-4">
        <LiveCarousel />
      </ScreenWash>
      <ScreenWash className="space-y-4 overflow-hidden rounded-xl p-4">
        <ResultHero />
        <FixtureHero />
      </ScreenWash>
    </Specimen>
  );
}

function MatchPage() {
  return (
    <Specimen
      title="Match page top"
      usage="The match page opens with back, the match's own title, Share and ⋯; the header without its card, with each side's top performers under it (as Scoreline lists scorers), and one action at most. Everything else lives in Share, the ⋯ menu or a tab, so the tabs start high on the screen. The sheet rises over it with the tabs, which then stay on screen as it scrolls."
      bodyClassName="p-0 sm:p-0"
    >
      <div className="mx-auto max-w-md overflow-hidden rounded-xl">
        <ScreenWash className="px-4 pb-10 pt-4">
          <MatchPageTop />
        </ScreenWash>
        <Sheet className="-mt-6 px-4 sm:px-4">
          <Tabs defaultValue="summary">
            <PinnedTabs label="Match sections" tabs={LIVE_MATCH_TABS} />
            <TabsContent value="summary">
              <OverStrip balls={THIS_OVER} total={5} />
            </TabsContent>
            {LIVE_MATCH_TABS.slice(1).map((t) => (
              <TabsContent
                key={t.value}
                value={t.value}
                className="text-sm text-muted-foreground"
              >
                The {t.label} panel.
              </TabsContent>
            ))}
          </Tabs>
        </Sheet>
      </div>
    </Specimen>
  );
}

function PinnedScore() {
  return (
    <Specimen
      title="Score line"
      usage="The match in one line, in the strip at the top of a phone screen (TopStrip) or the desktop header, once the header has scrolled away. It repeats the header, so screen readers skip it."
      bodyClassName="space-y-3"
    >
      <ScoreLine
        sides={[
          { code: "BAY", score: "151/8 (20)", dim: true },
          { code: "OTC", score: "152/5 (18.4)" },
        ]}
      />
      <ScoreLine
        sides={[
          { code: "HIL", score: "142/4 (16.3)" },
          { code: "RIV", score: "168/6 (20)", dim: true },
        ]}
      />
      <ScoreLine sides={[{ code: "NOR" }, { code: "EAS" }]} />
    </Specimen>
  );
}

function ShareActions() {
  return (
    <Specimen
      title="Share menu"
      usage="One Share button for a screen with several things to send, so they do not each take a button on the page: a finished match's link, summary image and report. An item that is a file is a link the browser saves at once (`file`), and its words say what comes. A screen with only a link shares it in one tap, with no menu."
    >
      <div className="flex justify-center py-1">
        <ShareMenu items={MATCH_SHARE_ITEMS} />
      </div>
    </Specimen>
  );
}

function Cards() {
  return (
    <Specimen
      title="Match lists"
      usage="Live and finished matches: two rows in batting order and one line. Upcoming: one card per competition, each fixture Scoreline's crest, time, crest."
      bodyClassName="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      <MatchCard
        href="#cricket"
        competition={LIVE.competition}
        status="live"
        first={{ ...LIVE.first, dim: true }}
        second={LIVE.second}
        note={<MatchNote tone="live">{LIVE.note}</MatchNote>}
      />
      <MatchCard
        href="#cricket"
        competition={RESULT.competition}
        status="completed"
        first={{ ...RESULT.first, dim: true }}
        second={RESULT.second}
        note={<MatchNote tone="result">{RESULT.note}</MatchNote>}
      />
      <UpcomingGroup />
    </Specimen>
  );
}

function Deliveries() {
  return (
    <Specimen
      title="Deliveries"
      usage="One chip per ball. Colour only for what matters: four, six, wicket, extras. Each chip reads out its meaning to screen readers."
      bodyClassName="space-y-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <BallChip kind="dot" label="0" />
        <BallChip kind="run" label="2" />
        <BallChip kind="four" label="4" />
        <BallChip kind="six" label="6" />
        <BallChip kind="wicket" label="W" />
        <BallChip kind="wicket" label="W+3" />
        <BallChip kind="extra" label="wd+1" />
        <BallChip kind="extra" label="nb+2" />
        <BallChip kind="extra" label="lb1" />
      </div>
      <Caption>BallChip kind: dot · run · four · six · wicket · extra</Caption>
      <OverStrip balls={THIS_OVER} total={5} />
      <OverStrip title="Over 16" balls={LAST_OVER} total={12} />
      <div className="flex items-center gap-1">
        {LAST_OVER.map((b, i) => (
          <BallChip key={i} size="sm" {...b} />
        ))}
      </div>
      <Caption>OverStrip · BallChip size=sm for the ball log</Caption>
    </Specimen>
  );
}

function Crease() {
  return (
    <Specimen
      title="At the crease"
      usage="A batter keeps their row for as long as they are in, and a new one takes the row of whoever left. Only the mark of the strike moves: the bat in green, on the scoring screen a soft green row as well. Then the bowler and this over."
    >
      <Card className="overflow-hidden">
        <CreaseTable
          batters={CREASE.batters}
          strikerName={CREASE.striker}
          bowler={CREASE.bowler}
        />
        <div className="space-y-2 border-t border-border px-4 py-3">
          <OverStrip balls={THIS_OVER} total={5} />
          <p className="font-score text-xs tabular-nums text-muted-foreground">
            Run rate {LIVE.rates.current} · Required rate {LIVE.rates.required}{" "}
            · Partnership 54 (38)
          </p>
        </div>
      </Card>
    </Specimen>
  );
}

function Keypad() {
  return (
    <Specimen
      title="Scoring keypad"
      usage="Large keys in a 4-column grid that fills the phone. Fours and sixes in their colours, the wicket key red, extras amber, actions grey."
    >
      <div className="mx-auto grid max-w-sm grid-cols-4 gap-2">
        {["0", "1", "2", "3"].map((r) => (
          <KeypadButton key={r} aria-label={`${r} runs`}>
            {r}
          </KeypadButton>
        ))}
        <KeypadButton tone="four" caption="Four">
          4
        </KeypadButton>
        <KeypadButton tone="six" caption="Six">
          6
        </KeypadButton>
        <KeypadButton tone="run" aria-label="5 runs">
          5
        </KeypadButton>
        <KeypadButton tone="wicket" caption="Wicket">
          W
        </KeypadButton>
        <KeypadButton tone="extra" caption="Wide">
          Wd
        </KeypadButton>
        <KeypadButton tone="extra" caption="No-ball">
          Nb
        </KeypadButton>
        <KeypadButton tone="extra" caption="Bye">
          B
        </KeypadButton>
        <KeypadButton tone="extra" caption="Leg bye">
          Lb
        </KeypadButton>
        <KeypadButton
          tone="action"
          caption="Undo"
          aria-label="Undo last ball"
          className="col-span-4"
        >
          <RotateCcw className="h-5 w-5" aria-hidden="true" />
        </KeypadButton>
      </div>
    </Specimen>
  );
}

function Scorecards() {
  return (
    <Specimen
      title="Scorecard"
      usage="Names left in Urbanist, figures right in Outfit; runs and wickets semibold, strike rate and economy muted. Not out in green."
      bodyClassName="grid gap-4 xl:grid-cols-2"
    >
      <BattingCard {...BATTING} />
      <div className="space-y-4">
        <BowlingCard {...BOWLING} />
        <Card className="p-4">
          <h3 className="mb-3 text-sm font-semibold text-foreground">
            Fall of wickets
          </h3>
          <FallOfWickets wickets={FALL_OF_WICKETS} />
        </Card>
      </div>
    </Specimen>
  );
}

function Best() {
  const { batters, bowlers } = RESULT_INNINGS[1]!.best;
  return (
    <Specimen
      title="Best of an innings"
      usage="On a match's Summary, each innings by those who did most: a batter never without balls, boundaries, strike rate and how they were out, a bowler never without overs, maidens and economy, in the Scorecard's columns. Bowlers under the batters, or beside them once each table has 360px. Fifties and three-wicket hauls in green."
    >
      <Card className="overflow-hidden">
        <BestFigures batters={batters} bowlers={bowlers} />
      </Card>
    </Specimen>
  );
}

function DismissalDetail() {
  return (
    <Specimen
      title="Dismissal detail"
      usage="On the match page a batter's name opens their profile (so do bowlers' names, and the top batters and bowlers on the summary), and the dismissal is a button: it opens the ball, who bowled to whom, how the batter went and the score at the fall, under their row. Several can be open; not-out batters stay plain. The printed report keeps the static card."
    >
      <div className="max-w-xl" data-specimen="dismissal-detail">
        <BattingCard {...BATTING_DETAIL} expandable />
      </div>
    </Specimen>
  );
}

function Award() {
  return (
    <Specimen
      title="Player of the match"
      usage="On the match page, one row at the top of Summary (PlayerAwardRow): picture with the award mark, name, figures at the end. In the report, which has the room, the full card under the result: name and side, and what they did as figure tiles."
    >
      <div className="space-y-3" data-specimen="award">
        <PlayerAwardRow award={RESULT_AWARD} href="#cricket" />
        <PlayerAwardRow
          award={{ ...RESULT_AWARD, name: "Siddharth Venkataraman", batting: null }}
          href="#cricket"
        />
        <PlayerAwardCard
          award={{
            name: "Arjun Mehta",
            avatarUrl: null,
            team: "Riverside Warriors",
            batting: { runs: 74, balls: 48, fours: 7, sixes: 3, notOut: true },
            bowling: { wickets: 2, runs: 21, overs: "3.0", maidens: 0 },
          }}
        />
        <PlayerAwardCard
          award={{
            name: "Ryan Martinez",
            avatarUrl: null,
            team: "Metro Strikers",
            batting: { runs: 50, balls: 31, fours: 5, sixes: 2, notOut: false },
            bowling: null,
          }}
        />
        <PlayerAwardCard
          award={{
            name: "Siddharth Venkataraman",
            avatarUrl: null,
            team: "Riverside Warriors",
            batting: null,
            bowling: { wickets: 4, runs: 18, overs: "4.0", maidens: 1 },
          }}
        />
      </div>
    </Specimen>
  );
}

function Partnerships() {
  return (
    <Specimen
      title="Partnerships"
      usage="One row per wicket stand on one scale: the bar is split by who scored (first batter dark, second light, extras grey), each batter's runs (balls) under it."
    >
      <PartnershipList
        inningsTotal={168}
        stands={[
          {
            key: "1",
            wicket: 1,
            names: ["Arjun Mehta", "Kabir Shah"],
            runs: 64,
            balls: 41,
            shares: [
              { runs: 38, balls: 22 },
              { runs: 22, balls: 19 },
            ],
            best: true,
          },
          {
            key: "2",
            wicket: 2,
            names: ["Arjun Mehta", "Dev Patel"],
            runs: 31,
            balls: 24,
            shares: [
              { runs: 12, balls: 9 },
              { runs: 17, balls: 15 },
            ],
            live: true,
          },
        ]}
      />
    </Specimen>
  );
}

const WORM = [
  [6, 0],
  [14, 0],
  [21, 1],
  [33, 1],
  [41, 1],
  [49, 2],
  [58, 2],
  [64, 2],
  [72, 3],
  [85, 3],
  [93, 3],
  [101, 4],
  [109, 4],
  [118, 4],
  [126, 5],
  [131, 5],
  [140, 5],
  [151, 6],
  [160, 6],
  [168, 6],
] as const;
const CHASE = [
  [8, 0],
  [15, 0],
  [27, 0],
  [34, 1],
  [40, 1],
  [52, 1],
  [60, 2],
  [69, 2],
  [75, 2],
  [82, 3],
  [91, 3],
  [100, 3],
  [108, 3],
  [117, 4],
  [124, 4],
  [133, 4],
  [142, 4],
] as const;
const sideOf = (rows: readonly (readonly [number, number])[]) =>
  rows.map(([runs, wkts], i) => ({
    over: i + 1,
    total: runs,
    totalWickets: wkts,
    runs: runs - (rows[i - 1]?.[0] ?? 0),
    wickets: wkts - (rows[i - 1]?.[1] ?? 0),
  }));

function Charts() {
  const sides = [
    { key: "riv", label: "RIV", series: 1 as const, overs: sideOf(WORM) },
    { key: "hil", label: "HIL", series: 2 as const, overs: sideOf(CHASE) },
  ];
  return (
    <Specimen
      title="Charts"
      usage="The two sides in the validated pair (series-1 / series-2), 2 px lines, bars 2 px apart with rounded tops, quiet gridlines, a legend with the scores and a hover read-out per over."
      bodyClassName="grid gap-4 xl:grid-cols-2"
    >
      <Card className="space-y-3 p-4">
        <ChartLegend
          items={[
            { label: "RIV", value: "168/6", series: 1, shape: "line" },
            { label: "HIL", value: "142/4", series: 2, shape: "line" },
          ]}
        />
        <WormChart
          label="Run progression: RIV 168/6 vs HIL 142/4"
          maxOvers={20}
          series={sides.map((s) => ({
            ...s,
            points: s.overs.map((o) => ({
              over: o.over,
              runs: o.total,
              wicketsSoFar: o.totalWickets,
              wickets: o.wickets,
            })),
          }))}
        />
      </Card>
      <Card className="space-y-3 p-4">
        <ChartLegend
          items={[
            { label: "RIV", series: 1 },
            { label: "HIL", series: 2 },
            { label: "Wicket", swatch: "bg-wicket", shape: "dot" },
          ]}
        />
        <OverBarsChart
          label="Runs per over: RIV vs HIL"
          maxOvers={20}
          series={sides}
        />
      </Card>
    </Specimen>
  );
}

function Standings() {
  return (
    <Specimen
      title="Points table"
      usage="Qualifying places get a green rank and a line under the last of them."
    >
      <PointsTable title="Summer League 2026" rows={STANDINGS} qualify={4} />
    </Specimen>
  );
}

function Profile() {
  return (
    <Specimen
      title="Player profile"
      usage="Scoreline's player page: given name light, family name large at the top; the sheet holds the tabs, the career tiles (an icon per label) and the batting profile as bars."
      bodyClassName="p-0 sm:p-0"
    >
      <div className="mx-auto max-w-md overflow-hidden rounded-xl">
        <ScreenWash className="px-5 pb-12 pt-6">
          <PlayerHeader
            name={PLAYER.name}
            role={PLAYER.role}
            detail={PLAYER.detail}
            team={PLAYER.team}
            actions={
              <Button variant="surface" size="sm">
                Follow
              </Button>
            }
          />
        </ScreenWash>
        <Sheet className="-mt-6">
          <ProfileSheet />
        </Sheet>
      </div>
    </Specimen>
  );
}

export function CricketSection() {
  return (
    <DocSection
      id="cricket"
      title="Cricket"
      description="The components only a cricket app needs, built from the same tokens."
    >
      <Identity />
      <PhotoPosition />
      <Headers />
      <MatchPage />
      <PinnedScore />
      <ShareActions />
      <Cards />
      <div className="grid gap-6 xl:grid-cols-2">
        <Deliveries />
        <Crease />
      </div>
      <Keypad />
      <Scorecards />
      <Best />
      <DismissalDetail />
      <Award />
      <Partnerships />
      <Charts />
      <Standings />
      <Profile />
    </DocSection>
  );
}
