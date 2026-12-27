"use client";

import { Circle, Gavel } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  copyAuctionSquads,
  getAuctionRegistrations,
  removeAuction,
  resetAuctionBidding,
  setUpAuction,
} from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { ListRow, rowColumns } from "~/components/ds/list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ds/tabs";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { ownedTeamIds } from "~/lib/auction/engine";
import {
  ruleLines,
  setupSteps,
  summarise,
  type SetupStep,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type { SquadSync } from "~/lib/auction/store";
import type {
  AuctionData,
  AuctionDoc,
  AuctionTeam,
  LiveDoc,
  PoolDoc,
  ResultsDoc,
} from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { noteRunsTeam } from "~/lib/claims/on-device";
import { listed } from "~/lib/claims/words";
import { setUrlParam } from "~/lib/url-state";
import { cn } from "~/lib/utils";
import { squadCopyMessages } from "./squad-copy-report";
import { attempt } from "./attempt";
import { wrapLabel } from "./classes";
import { AuctionShareMenu } from "./auction-share-menu";
import { CategoriesSection } from "./categories-section";
import { AuctionStatusLine, TeamList } from "./parts";
import { PoolSection } from "./pool-section";
import { RegistrationsPanel } from "./registrations-panel";
import { RuleList, RulesDialog, type RulePart } from "./rules-dialog";
import { TeamsSection } from "./teams-section";
import { TradeDialog } from "./trade-dialog";
import { useAuction } from "./use-auction";

/**
 * The tournament's Auction tab. For organisers it is where the auction is
 * set up (rules, teams and owners, the pool, registrations) and finished
 * off (trades, squads to the teams); for everyone else, where it stands
 * and the way to the board. The bidding itself is on its own screens.
 */

function SetUp({
  tournamentId,
  isOrganiser,
  over,
}: {
  tournamentId: string;
  isOrganiser: boolean;
  over: boolean;
}) {
  const [busy, setBusy] = useState(false);
  if (!isOrganiser || over) {
    return (
      <EmptyState
        icon={Gavel}
        title="This tournament has no auction"
        description="Its organisers can set one up while the tournament runs."
      />
    );
  }
  const start = async () => {
    setBusy(true);
    await attempt(() => setUpAuction(tournamentId));
    setBusy(false);
  };
  return (
    <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
      <h3 className="text-base font-semibold text-foreground">
        Run a player auction
      </h3>
      <p className="text-sm text-muted-foreground">
        Every team gets the same purse and bids for players from a pool. One
        person runs it from their phone, everyone follows on theirs or on a big
        screen, and the squads go to the teams when it is over. Nothing is
        charged: the amounts only decide who gets whom.
      </p>
      <Button loading={busy} onClick={() => void start()}>
        Set up the auction
      </Button>
    </section>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The way back from an auction set up by mistake, at the end of the set-up.
 * With it gone, the tournament's page is as it was before.
 */
function RemoveAuction({
  tournamentId,
  players,
}: {
  tournamentId: string;
  players: number;
}) {
  const [ask, confirmDialog] = useConfirm();
  const [busy, setBusy] = useState<"asking" | "removing" | null>(null);

  const remove = async () => {
    setBusy("asking");
    const sent = await attempt(() => getAuctionRegistrations(tournamentId));
    setBusy(null);
    if (!sent) return;
    const names = sent.filter((r) => r.status === "pending").length;
    const goes = [
      "Its rules",
      players > 0 && `the list of ${plural(players, "player")}`,
      names > 0 && `${plural(names, "name")} sent in`,
    ]
      .filter(Boolean)
      .join(", ")
      .replace(/, ([^,]+)$/, " and $1");
    const ok = await ask({
      title: "Remove the auction?",
      description: `${goes} go with it. The teams and the players' own pages stay.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    setBusy("removing");
    const done = await attempt(() => removeAuction(tournamentId));
    if (done) toast.success("The auction is removed");
    setBusy(null);
  };

  return (
    <div>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive"
        loading={busy !== null}
        onClick={() => void remove()}
      >
        {busy === "removing" ? "Removing" : "Remove the auction"}
      </Button>
      {confirmDialog}
    </div>
  );
}

/** Says what a copy of the squads did, and which teams it left alone. */
function reportCopy(sync: SquadSync): void {
  const say = squadCopyMessages(sync);
  if (say.done) toast.success(say.done);
  if (say.skipped) toast.message(say.skipped);
  if (say.missing) toast.error(say.missing);
}

/** What the organiser does once players have teams. */
function AfterBidding({
  tournamentId,
  auction,
  pool,
  results,
  live,
  summary,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  results: ResultsDoc | null;
  live: LiveDoc | null;
  summary: AuctionSummary;
}) {
  const [ask, confirmDialog] = useConfirm();
  const [trading, setTrading] = useState(false);
  const [busy, setBusy] = useState<"copy" | "reset" | null>(null);
  const blocked = !!live?.lot;

  const copy = async () => {
    const ok = await ask({
      title: "Copy the squads to the teams?",
      description:
        "Every player the auction placed joins their team's own squad, ready for the fixtures. A player a trade moved leaves the team they were in. Nobody else in a squad is touched, and you can run this again after a change.",
      confirmLabel: "Copy squads",
    });
    if (!ok) return;
    setBusy("copy");
    const sync = await attempt(() => copyAuctionSquads(tournamentId));
    if (sync) reportCopy(sync);
    setBusy(null);
  };

  const reset = async () => {
    const ok = await ask({
      title: "Start the bidding over?",
      description:
        "Everything bid, sold and passed is removed. The rules, teams, pool and players placed before the start stay; those placed after it go back to the pool. Squads already copied to the teams are not changed.",
      confirmLabel: "Start over",
      destructive: true,
    });
    if (!ok) return;
    setBusy("reset");
    const done = await attempt(() => resetAuctionBidding(tournamentId));
    if (done) toast.success("The auction is back to its setup");
    setBusy(null);
  };

  return (
    <section aria-labelledby="auction-after" className="space-y-3">
      <h3
        id="auction-after"
        className="text-base font-semibold text-foreground"
      >
        After the bidding
      </h3>
      <div className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
        <p className="text-sm text-muted-foreground">
          {auction.squads_synced_at
            ? "The squads have been copied to the teams. Copy again after a trade or a late change."
            : "When the squads are settled, copy them to the teams so fixtures and scoring use them."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={auction.status === "finished" ? "primary" : "outline"}
            disabled={summary.sold === 0 || blocked || busy !== null}
            loading={busy === "copy"}
            onClick={() => void copy()}
          >
            Copy squads to the teams
          </Button>
          <Button
            variant="outline"
            disabled={summary.sold === 0 || blocked || busy !== null}
            onClick={() => setTrading(true)}
          >
            Record a trade
          </Button>
        </div>
        {blocked && (
          <p className="text-xs text-muted-foreground">
            Finish with the player on the block first.
          </p>
        )}
      </div>
      <Disclosure title="Start over">
        <div className="space-y-3 px-4 pb-4">
          <p className="text-sm text-muted-foreground">
            Removes the bidding and goes back to the setup, for a practice round
            or a false start.
          </p>
          <Button
            variant="destructive"
            size="sm"
            loading={busy === "reset"}
            disabled={busy !== null}
            onClick={() => void reset()}
          >
            Start the bidding over
          </Button>
        </div>
      </Disclosure>
      {trading && (
        <TradeDialog
          tournamentId={tournamentId}
          auction={auction}
          pool={pool}
          results={results}
          summary={summary}
          onOpenChange={setTrading}
        />
      )}
      {confirmDialog}
    </section>
  );
}

/**
 * For whoever runs one of the teams without organising the tournament:
 * they copy their own team's auction squad. The server checks it again.
 */
function OwnSquadCopy({
  tournamentId,
  teams,
}: {
  tournamentId: string;
  /** Those they run that the auction gave somebody. */
  teams: readonly AuctionTeam[];
}) {
  const [busy, setBusy] = useState(false);
  const one = teams.length === 1;
  const copy = async () => {
    setBusy(true);
    const sync = await attempt(() => copyAuctionSquads(tournamentId));
    if (sync) reportCopy(sync);
    setBusy(false);
  };
  return (
    <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
      <p className="text-sm text-muted-foreground wrap-break-word">
        {`You run ${listed(teams.map((t) => t.name))}. Copy ${one ? "its auction squad to the team" : "their auction squads to the teams"}, ready for the fixtures. Nobody already in ${one ? "the" : "a"} squad is touched.`}
      </p>
      <Button variant="outline" loading={busy} onClick={() => void copy()}>
        {one ? "Copy my team's squad" : "Copy my teams' squads"}
      </Button>
    </section>
  );
}

/**
 * The organiser's parts of the tab, each a tab of its own: one job at a
 * time instead of one long page. Results once the bidding has started.
 */
export type HubPart =
  | "rules"
  | "categories"
  | "teams"
  | "players"
  | "registration"
  | "results";

const PARTS: readonly HubPart[] = [
  "rules",
  "categories",
  "teams",
  "players",
  "registration",
  "results",
];

/** A count beside a part's name: "Players 33". */
function PartCount({ n }: { n: number }) {
  return <span className="font-score tabular-nums opacity-70">{n}</span>;
}

/** Where each step of getting ready is done. */
const STEP_PART: Record<SetupStep["key"], HubPart> = {
  rules: "rules",
  teams: "teams",
  players: "players",
  owners: "teams",
};

/** `?part=` as asked, if it is one this auction has. */
function partOf(raw: string | null, started: boolean): HubPart | null {
  const part = PARTS.find((p) => p === raw);
  if (!part || (part === "results" && !started)) return null;
  return part;
}

/**
 * The part a visit opens on: before the start, the first step still to
 * do; once it is over, the results; otherwise the teams and their owners.
 */
export function defaultHubPart(
  status: AuctionDoc["status"],
  next: SetupStep["key"] | null,
): HubPart {
  if (status === "finished") return "results";
  if (status === "setup" && next) return STEP_PART[next];
  return "teams";
}

/**
 * Before the start, what is still to do, each step a row that leads to its
 * section: an organiser running a first auction sees the way through setup,
 * and the list goes as they get there.
 */
function ReadyList({
  todo,
  onPick,
  className,
}: {
  todo: SetupStep[];
  onPick: (step: SetupStep["key"]) => void;
  className?: string;
}) {
  if (todo.length === 0) return null;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border",
        className,
      )}
    >
      <ul aria-label="Getting the auction ready" className={rowColumns}>
        {todo.map((step) => (
          <li key={step.key}>
            <ListRow
              onClick={() => onPick(step.key)}
              label={`${step.label}: ${step.done ? step.detail : "to do"}`}
              leading={
                <Circle
                  className="h-5 w-5 text-muted-foreground"
                  aria-hidden="true"
                />
              }
              title={step.label}
              subtitle={step.detail}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuctionHub({
  tournamentId,
  tournamentName,
  clubId,
  isOrganiser,
  runs,
  over,
  initial,
}: {
  tournamentId: string;
  tournamentName: string;
  clubId: string | null;
  isOrganiser: boolean;
  /** The teams a visitor runs, by id: their squads they copy themselves. */
  runs: readonly string[];
  /** The tournament is completed or cancelled. */
  over: boolean;
  initial: AuctionData;
}) {
  const data = useAuction(tournamentId, initial);
  const { auction, pool, results, live } = data;
  const [editing, setEditing] = useState<RulePart | null>(null);
  const { user } = useAuth();
  useEffect(() => {
    // Somebody may say they are a player this auction made.
    if (isOrganiser && user) noteRunsTeam(user.id);
  }, [isOrganiser, user]);
  // The organiser's part of the tab, kept in the address (`?part=`).
  const params = useSearchParams();
  const [chosen, setChosen] = useState<string | null>(() => params.get("part"));
  // The teams this person bids for: their way in is their own button.
  const mine = useMemo(
    () => (auction ? ownedTeamIds(auction, user?.id) : []),
    [auction, user?.id],
  );
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );

  if (!auction || !summary) {
    return (
      <SetUp
        tournamentId={tournamentId}
        isOrganiser={isOrganiser}
        over={over}
      />
    );
  }

  const { rules } = auction;
  const started = auction.status !== "setup";
  const board = `/tournaments/${tournamentId}/auction`;
  // Any time but with a player on the block (their bids were taken under
  // the rules as they stand) or once it is over.
  const rulesOpen = auction.status !== "finished" && !live?.lot;
  const myTeams = auction.teams.filter((team) => mine.includes(team.id));
  const own = summary.teams
    .filter(({ team, players }) => players.length > 0 && runs.includes(team.id))
    .map(({ team }) => team);
  const steps = setupSteps(auction, pool);
  // What is done is in the parts below; the checklist has only what is still
  // to do, and a pool too small for the squads: the auction may start with it.
  const todo = steps.items.filter((step) => !step.done || step.short);
  // Named by the lead button beside the status. A pool too small has none.
  const oneStep = todo.length === 1 && Boolean(steps.next);
  const fallback = defaultHubPart(auction.status, steps.next?.key ?? null);
  // The part a visit opens on is settled once, when the auction is there:
  // it never moves under the organiser as steps get done (a dialog open
  // in it would close). A part they choose is kept in the address.
  if (partOf(chosen, started) === null) setChosen(fallback);
  const part = partOf(chosen, started) ?? fallback;
  const show = (next: HubPart) => {
    setChosen(next);
    setUrlParam("part", next);
  };
  // A step of the checklist opens its part, brought into view.
  const pick = (step: SetupStep["key"]) => {
    show(STEP_PART[step]);
    document
      .getElementById("auction-parts")
      ?.scrollIntoView?.({ block: "start" });
  };
  const bids = myTeams.length > 0 && rules.owner_bidding;
  const finished = auction.status === "finished";
  const teamWords = myTeams.length === 1 ? myTeams[0]!.name : "your teams";
  const boardLabel =
    bids && !finished
      ? `Bid for ${teamWords}`
      : auction.status === "live"
        ? "Watch the auction"
        : "See the board";

  const rulesSection = (
    <section aria-labelledby="auction-rules" className="space-y-3">
      <h3
        id="auction-rules"
        className="text-base font-semibold text-foreground"
      >
        Rules
      </h3>
      {isOrganiser ? (
        <RuleList
          rules={rules}
          onPick={rulesOpen ? setEditing : undefined}
          categories={{ onClick: () => show("categories") }}
        />
      ) : (
        <ul
          className={cn(cardSurface, "space-y-1.5 p-4 text-sm text-foreground")}
        >
          {ruleLines(rules).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {isOrganiser && !rulesOpen && (
        <p className="text-xs text-muted-foreground">
          {auction.status === "finished"
            ? "Reopen the auction to change its rules."
            : "Sell or pass the player on the block, then change the rules."}
        </p>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Given the width, the buttons stand at the end of the first row. */}
      <section
        className={cn(
          cardSurface,
          "grid gap-3 p-4 *:min-w-0 sm:p-5 lg:grid-cols-[minmax(14rem,1fr)_auto] lg:items-center lg:gap-x-6",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <AuctionStatusLine
            status={live?.status ?? auction.status}
            summary={summary}
          />
          {/* One step left: the button beside it names it, so on a wide
              screen its state is here and not in a list of one. */}
          {isOrganiser && !started && oneStep && (
            <span className="text-sm text-muted-foreground max-lg:hidden">
              · {todo[0]!.detail}
            </span>
          )}
        </div>
        {myTeams.length > 0 && !finished && (
          // An owner learns here where and how they bid.
          <p className="text-sm text-foreground lg:col-span-2">
            {bids
              ? started
                ? `You bid for ${teamWords} from the auction's page, on this phone.`
                : `You bid for ${teamWords}. Open the auction's page when it starts: your Bid button is there.`
              : `You run ${teamWords}. The auctioneer takes the bids in this auction: call yours out in the room.`}
          </p>
        )}
        {isOrganiser && !started && (
          <ReadyList
            todo={todo}
            onPick={pick}
            className={oneStep ? "lg:hidden" : "lg:col-span-2"}
          />
        )}
        <div className="flex flex-wrap items-center gap-2 lg:col-start-2 lg:row-start-1">
          {isOrganiser && !started && steps.next && (
            // The first step still missing leads; the screen waits for it.
            <Button onClick={() => pick(steps.next!.key)}>
              {steps.next.label}
            </Button>
          )}
          {isOrganiser && auction.status !== "finished" && (
            <Button
              variant={!started && steps.next ? "outline" : "primary"}
              asChild
            >
              <Link href={`${board}/run`}>
                {started ? "Run the auction" : "Open the auction screen"}
              </Link>
            </Button>
          )}
          {/* An organiser runs it from the screen above; the board is in
              the share menu, unless they bid for a team there too. */}
          {(!isOrganiser || finished || bids) && (
            <Button
              variant={isOrganiser ? "outline" : "primary"}
              className={wrapLabel.md}
              asChild
            >
              <Link href={board}>{boardLabel}</Link>
            </Button>
          )}
          <AuctionShareMenu
            tournamentId={tournamentId}
            tournamentName={tournamentName}
            data={{ auction, pool, results, live }}
          />
        </div>
      </section>

      {isOrganiser ? (
        <Tabs
          id="auction-parts"
          value={part}
          onValueChange={(value) => show(value as HubPart)}
          className="scroll-mt-24"
        >
          <TabsList aria-label="The auction's parts">
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="categories">Categories</TabsTrigger>
            <TabsTrigger value="teams">
              Teams <PartCount n={auction.teams.length} />
            </TabsTrigger>
            <TabsTrigger value="players">
              Players <PartCount n={pool?.players.length ?? 0} />
            </TabsTrigger>
            <TabsTrigger value="registration">Registration</TabsTrigger>
            {started && <TabsTrigger value="results">Results</TabsTrigger>}
          </TabsList>
          <TabsContent value="rules">{rulesSection}</TabsContent>
          <TabsContent value="categories">
            <CategoriesSection
              tournamentId={tournamentId}
              auction={auction}
              pool={pool}
              summary={summary}
            />
          </TabsContent>
          <TabsContent value="teams">
            <TeamsSection
              tournament={{ id: tournamentId, name: tournamentName }}
              auction={auction}
              summary={summary}
              onEditRules={() => setEditing("bids")}
            />
          </TabsContent>
          <TabsContent value="players">
            <PoolSection
              tournamentId={tournamentId}
              clubId={clubId}
              auction={auction}
              pool={pool}
              summary={summary}
            />
          </TabsContent>
          <TabsContent value="registration">
            <RegistrationsPanel
              tournamentId={tournamentId}
              tournamentName={tournamentName}
              open={auction.registration_open}
              canChange={auction.status !== "finished"}
            />
          </TabsContent>
          {started && (
            <TabsContent value="results">
              <AfterBidding
                tournamentId={tournamentId}
                auction={auction}
                pool={pool}
                results={results}
                live={live}
                summary={summary}
              />
            </TabsContent>
          )}
        </Tabs>
      ) : (
        <>
          {rulesSection}
          <section aria-labelledby="auction-teams" className="space-y-2">
            <h3
              id="auction-teams"
              className="text-base font-semibold text-foreground"
            >
              Teams
            </h3>
            <TeamList summary={summary} rules={rules} mine={mine} columns />
          </section>
          {started && !live?.lot && own.length > 0 && (
            <OwnSquadCopy tournamentId={tournamentId} teams={own} />
          )}
        </>
      )}

      {isOrganiser && !started && (
        <RemoveAuction
          tournamentId={tournamentId}
          players={pool?.players.length ?? 0}
        />
      )}

      {editing && (
        <RulesDialog
          tournamentId={tournamentId}
          rules={rules}
          part={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </div>
  );
}
