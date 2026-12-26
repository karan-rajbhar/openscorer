"use client";

/**
 * The control room: a match's stream, run from a laptop. On the left what is
 * on the picture, always in sight; on the right the keys for what goes up by
 * hand (`by-hand.tsx`, the list the app's remote has) and under them, in two
 * columns, what is set up before a match (`settings.tsx`).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Loader2, RotateCcw, XCircle } from "lucide-react";
import { getOverlaySnapshots } from "~/app/overlay/snapshot-actions";
import { BackLink } from "~/components/ds/back-link";
import { useFreshMatch, useStageMatch } from "~/components/overlay/overlay-data";
import { OverlayPreview } from "~/components/overlay/overlay-preview";
import { ballsPerOverOf, oversText, teamCode } from "~/components/overlay/packages/shared/facts";
import type { LiveMatchState, OverlaySnapshots } from "~/components/overlay/types";
import { useOverlayProducer } from "~/components/overlay/use-overlay-producer";
import { useOverlayLayers } from "~/components/overlay/use-overlay-state";
import { ChannelPicker } from "~/components/streaming/channel-picker";
import { RemoteControlPanel } from "~/components/streaming/remote-control-panel";
import { useLiveState } from "~/lib/hooks/useLiveState";
import type { Match } from "~/lib/match-types";
import { asSent } from "~/lib/overlay/as-sent";
import { deskOf, LAYOUTS, LINE_MS, onAir, type DeskKey } from "~/lib/overlay/desk";
import { readTables } from "~/lib/overlay/tables";
import { useDeskTime } from "~/lib/overlay/use-desk-time";
import { sceneOf } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE, DEMO_SNAPSHOTS } from "../demo-data";
import { ByHand, lineMs, OnAirRow, OwnWords, whatNow, type Stay } from "./by-hand";
import { BUTTON, CommandStatusLine, Panel, QUIET } from "./parts";
import { Automatic, Hold, holdName, Look, Sound, Sponsors } from "./settings";

interface ControlClientProps {
  matchId: string;
  initialState: LiveMatchState | null;
  initialMatch: Match | null;
  /** Server clock when the page was rendered (ms). */
  serverNow?: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Typing, or in a dialog: no key of the page is meant. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.matches("input:not([type=checkbox], [type=range]), textarea, select") ||
    target.isContentEditable ||
    !!target.closest("[role=dialog]"));

export function ControlClient({
  matchId,
  initialState,
  initialMatch,
  serverNow,
}: ControlClientProps) {
  const isDemo = matchId === "test";
  const isRealMatch = UUID_REGEX.test(matchId);
  const [demoState, setDemoState] = useState<LiveMatchState>(
    initialState ?? DEMO_MATCH_STATE,
  );
  // Live score: one listener on live_state/{matchId} (1 read per change), also
  // after the last ball: the stream's show goes on, and the player of the match
  // is named then. A match that was over when the page opened is followed only
  // if the producer asks for it (e.g. a scorer has undone the final ball).
  const [resumeLive, setResumeLive] = useState(false);
  const isFinished =
    initialState?.status === "completed" || initialState?.status === "abandoned";
  const live = useLiveState(matchId, {
    enabled: isRealMatch && (!isFinished || resumeLive),
    pauseWhenHidden: false,
  });
  const state = isDemo ? demoState : (live.state ?? initialState);
  // Read again when it changes (its teams, the player of the match).
  const pageMatch = useFreshMatch(matchId, initialMatch ?? (isDemo ? DEMO_MATCH_DETAILS : null), live);

  // What is on air: the overlay state (one listener), as the overlay sees it.
  const producer = useOverlayProducer(matchId, isDemo);
  const { doc, send, choose, last } = producer;
  // What is set shows at once, before the stream has it.
  const chosen = asSent(doc, last, { waiting: producer.waiting });
  const bpo = ballsPerOverOf(pageMatch);
  const layers = useOverlayLayers({
    doc,
    loaded: producer.loaded,
    state,
    match: pageMatch,
    serverNow,
    muted: true,
    ballsPerOver: bpo,
  });
  const { scene } = layers;
  const listening = producer.status === "connected";
  // Scorecards in the preview follow the live scorecard, as on air.
  const match = useStageMatch(matchId, pageMatch, layers);

  // The tournament's tables, which the stream reads for itself.
  const [tables, setTables] = useState<OverlaySnapshots | null | undefined>(
    isDemo ? DEMO_SNAPSHOTS : undefined,
  );
  const inTournament = isRealMatch && !!pageMatch?.tournament_id;
  useEffect(() => {
    if (!inTournament) return;
    let here = true;
    readTables(matchId).then(
      (read) => here && setTables(read),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [inTournament, matchId]);
  const drawn = { ...layers, snapshots: { ...tables, ...layers.snapshots } };

  const [ahead] = useState(() => (serverNow === undefined ? 0 : serverNow - Date.now()));
  const now = useDeskTime(doc, ahead);
  const at = { doc, now, live: state, match, tables };
  const groups = deskOf(at);
  const rows = onAir(at, layers);

  const [stay, setStay] = useState<Stay>({ put: false, seconds: LINE_MS / 1000 });
  const press = (key: DeskKey) => {
    if (key.hide) void send(key.hide, `${key.name}, taken off`);
    else if (key.why === null) {
      void send(key.show(stay.put || key.kind === "line" ? lineMs(stay) : undefined), key.name);
    }
  };
  const clearAll = useCallback(
    () => void send({ type: "PANIC_CLEAR" }, "Graphics cleared, the score bar stays"),
    [send],
  );

  // Keyboard shortcuts for whoever runs the graphics from a laptop.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    onKey.current = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTyping(e.target)) return;
      const pressed = e.key.toUpperCase();
      const key = groups
        .flatMap((g) => g.parts.flatMap((p) => p.keys))
        .find((k) => k.shortcut === pressed);
      if (e.key !== "Escape" && !key) return;
      e.preventDefault();
      if (key) document.getElementById(`key-${key.id}`)?.click();
      else clearAll();
    };
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const team1 = state?.team1_name ?? pageMatch?.team1?.name ?? "Team 1";
  const team2 = state?.team2_name ?? pageMatch?.team2?.name ?? "Team 2";
  const code1 = teamCode(state?.team1_short_name ?? pageMatch?.team1?.short_name, team1);
  const code2 = teamCode(state?.team2_short_name ?? pageMatch?.team2?.short_name, team2);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#080c14] text-slate-100">
      <header className="z-40 border-b border-white/10 bg-[#0b0f18]/95 py-3 backdrop-blur-sm lg:sticky lg:top-0">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <BackLink
              href={isRealMatch ? `/matches/${matchId}` : "/"}
              aria-label={isRealMatch ? "Back to the match" : "Back"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </BackLink>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-white text-balance">
                Control room
              </h1>
              {/* The names give way, the score never does. */}
              <p className="flex gap-2 text-sm text-slate-400">
                <span className="min-w-0 truncate">
                  <span className="max-sm:sr-only">
                    {team1} v {team2}
                  </span>
                  <span aria-hidden="true" className="sm:hidden">
                    {code1} v {code2}
                  </span>
                </span>
                {state && (
                  <span className="shrink-0 font-score tabular-nums text-slate-200">
                    {state.total_runs ?? 0}/{state.total_wickets ?? 0} (
                    {oversText(state.total_balls, bpo)} ov)
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm",
                listening
                  ? "bg-emerald-500/10 text-emerald-300"
                  : "bg-amber-500/15 text-amber-200",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-2 w-2 rounded-full",
                  listening ? "bg-emerald-400" : "bg-amber-400",
                )}
              />
              {listening
                ? "Connected"
                : producer.status === "error"
                  ? "Connection lost, retrying"
                  : "Connecting…"}
            </span>
            {isRealMatch && isFinished && !resumeLive && (
              <button
                type="button"
                onClick={() => setResumeLive(true)}
                className={QUIET}
                title="The match was over when this page was opened"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Resume live updates
              </button>
            )}
            {isRealMatch && (
              <Link href={`/matches/${matchId}/stream`} className={QUIET}>
                Stream setup
              </Link>
            )}
            <a
              href={`/overlay/${matchId}`}
              target="_blank"
              rel="noopener noreferrer"
              className={QUIET}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open overlay
            </a>
            <button
              type="button"
              onClick={clearAll}
              className={`${BUTTON} border-red-500 bg-red-600 text-white hover:bg-red-500`}
              title="Takes off every card and line (Esc)"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Clear graphics
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1800px] grid-cols-1 items-start gap-4 p-4 lg:grid-cols-3">
        {/* In sight whatever key is pressed further down. */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          <Panel title="On air" hint="The stream's graphics as people see them, over the camera.">
            <OverlayPreview
              state={state}
              match={match}
              layers={drawn}
              label="Preview of the overlay on air"
            />
            <ul className="mt-3 space-y-2 text-sm">
              {scene.hold && (
                <OnAirRow
                  what="Holding the score:"
                  name={holdName(scene.hold)}
                  off="Let it go on"
                  onOff={() => void send({ type: "SET_HOLD", hold: null }, "The score goes on")}
                />
              )}
              {rows.map((row, i) => (
                <OnAirRow
                  key={i}
                  what={row.kind === "full" ? "Card:" : "Line:"}
                  name={row.name}
                  note={whatNow(row, now)}
                  off="Take it off"
                  onOff={() => void send(row.hide, `${row.name}, taken off`)}
                />
              ))}
              {scene.showBug ? (
                <OnAirRow
                  what="Score bar:"
                  name={LAYOUTS.find((l) => l.id === scene.layout)!.label.toLowerCase()}
                />
              ) : (
                <OnAirRow
                  what="Score bar:"
                  name="hidden"
                  off="Show it"
                  onOff={() => void send({ type: "TOGGLE_BUG", visible: true }, "Score bar shown")}
                />
              )}
            </ul>
            <div className="mt-3">
              <CommandStatusLine
                last={last}
                listening={listening}
                onRetry={producer.retry}
              />
            </div>
          </Panel>
          {isDemo && <Practice onChange={setDemoState} />}
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          <ByHand
            groups={groups}
            stay={stay}
            onStay={setStay}
            onPress={press}
            under={{
              tournament: inTournament && (
                <TournamentData matchId={matchId} send={send} />
              ),
            }}
          />
          {/* Each column fills up by itself, as the cards are of very different heights. */}
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <OwnWords scene={scene} stay={stay} send={send} />
              <Hold scene={scene} send={send} />
              <Automatic doc={chosen} send={send} choose={choose} />
              <Sound scene={scene} send={send} />
            </div>
            <div className="min-w-0 space-y-4">
              <Look scene={sceneOf({}, chosen?.scene)} match={pageMatch} choose={choose} />
              <Sponsors scene={scene} send={send} />
              {isRealMatch && (
                <>
                  <Panel
                    title="The ground's link"
                    hint="Set up once in the streaming app. Then each match is put on it here."
                  >
                    {/* The app's own components, in its dark colours. */}
                    <div className="dark text-foreground">
                      <ChannelPicker matchId={matchId} />
                    </div>
                  </Panel>
                  <Panel title="Stream Deck" hint="Run the graphics from its buttons, through Bitfocus Companion.">
                    <div className="dark text-foreground">
                      <RemoteControlPanel matchId={matchId} />
                    </div>
                  </Panel>
                </>
              )}
              <details className="rounded-xl border border-white/10 bg-[#0e131d] p-4 text-sm">
                <summary className="cursor-pointer font-semibold text-white">
                  Keyboard shortcuts
                </summary>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-slate-300">
                  {groups
                    .flatMap((g) => g.parts.flatMap((p) => p.keys))
                    .filter((k) => k.shortcut)
                    .map((k) => (
                      <div key={k.id} className="contents">
                        <dt>
                          <kbd className="font-mono">{k.shortcut}</kbd>
                        </dt>
                        <dd>{k.name}</dd>
                      </div>
                    ))}
                  <dt>
                    <kbd className="font-mono">Esc</kbd>
                  </dt>
                  <dd>Clear graphics</dd>
                </dl>
              </details>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

/** The stream reads the tables now and then: this sends them as they are now. */
function TournamentData({ matchId, send }: { matchId: string; send: ReturnType<typeof useOverlayProducer>["send"] }) {
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setNote(null);
    const res = await getOverlaySnapshots(matchId);
    setLoading(false);
    if (res.error !== null) {
      setNote(res.error);
      return;
    }
    const parts = [
      res.data.pointsTable && "points table",
      res.data.leaderboard && "leaders",
      res.data.nextFixture && "next match",
      res.data.series && "players' figures",
    ].filter(Boolean);
    setNote(parts.length ? `Sent: ${parts.join(", ")}` : "No tournament data yet");
    void send({ type: "SET_SNAPSHOTS", snapshots: res.data }, "The tournament as it is now");
  };
  return (
    <div className="space-y-1 text-sm">
      <button type="button" className={QUIET} disabled={loading} onClick={() => void load()}>
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Send the tables as they are now
      </button>
      <p className="text-slate-400" role="status">
        {note ?? "After another match has ended while yours goes on."}
      </p>
    </div>
  );
}

/** The demo match: a ball on this page only. */
function Practice({ onChange }: { onChange: React.Dispatch<React.SetStateAction<LiveMatchState>> }) {
  const ball = (runs: number, wicket = false) =>
    onChange((s) => ({
      ...s,
      total_runs: (s.total_runs ?? 0) + runs,
      total_wickets: (s.total_wickets ?? 0) + (wicket ? 1 : 0),
      total_balls: (s.total_balls ?? 0) + 1,
      striker_runs: wicket ? s.striker_runs : (s.striker_runs ?? 0) + runs,
      striker_balls: (s.striker_balls ?? 0) + 1,
      last_ball_runs: runs,
      last_ball_is_wicket: wicket,
      last_ball_dismissed_player: wicket ? s.striker_name : null,
      last_ball_seq: (s.last_ball_seq ?? 0) + 1,
      runs_needed: s.runs_needed !== null ? Math.max(0, s.runs_needed - runs) : null,
      balls_remaining: s.balls_remaining !== null ? Math.max(0, s.balls_remaining - 1) : null,
    }));
  return (
    <Panel title="Practice match" hint="Changes the score on this page only.">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={QUIET} onClick={() => ball(1)}>
          Add a single
        </button>
        <button type="button" className={QUIET} onClick={() => ball(4)}>
          Add a four
        </button>
        <button type="button" className={QUIET} onClick={() => ball(6)}>
          Add a six
        </button>
        <button type="button" className={QUIET} onClick={() => ball(0, true)}>
          Add a wicket
        </button>
        <button type="button" className={QUIET} onClick={() => onChange(DEMO_MATCH_STATE)}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reset
        </button>
      </div>
    </Panel>
  );
}
