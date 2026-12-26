"use client";

/**
 * "Stream this match" on the site, in the order in which it is done: the
 * link, adding it to a streaming app, how it looks, the sponsors, a test, who
 * else may run it, the ground's own link. What only few need is behind
 * "More". Everybody may take the link; the rest is for who may change what
 * the stream shows. The app's page is `mobile/src/app/matches/[id]/stream.tsx`.
 */

import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Check, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import { Card, CardHeader } from "~/components/ds/card";
import { Checkbox, Input } from "~/components/ds/field";
import { MatchStreamers } from "~/components/matches/match-streamers-section";
import { ChannelPicker } from "~/components/streaming/channel-picker";
import { CopyField } from "~/components/streaming/copy-field";
import { useMediaQuery } from "~/lib/hooks/useMediaQuery";
import type { Match } from "~/lib/match-types";
import { asSent } from "~/lib/overlay/as-sent";
import { linkWith } from "~/lib/overlay/channel-link";
import { BY_ITSELF, byThemselves, switchThem, THEY_COME } from "~/lib/overlay/choices";
import { TEST_SAYS, testLine } from "~/lib/overlay/desk";
import { keptBy, sponsorsOnStream, streamSponsors } from "~/lib/overlay/sponsor-items";
import type { MatchSponsors } from "~/lib/overlay/sponsors";
import { LATE_SECONDS, MORE, STREAM_TOOLS, TROUBLESHOOTING, type StreamToolId } from "~/lib/overlay/stream-help";
import { sceneOf } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { ColourPicker, LookPicker, PlacePicker } from "./look-pickers";
import { OBS_REPLAY_SETUP_STEPS } from "./obs-bridge";
import { resolveOverlayTheme } from "./overlay-themes";
import { useOverlayProducer } from "./use-overlay-producer";

interface StreamSetupProps {
  matchId: string;
  overlayUrl: string;
  qrDataUrl: string | null;
  match: Match;
  /** May change what the stream shows: who scores the match, and its streamers. */
  canProduce: boolean;
  /** Who scores it also says who else may. */
  scores: boolean;
  /** The logos of its club or its tournament. */
  theirs: MatchSponsors | null;
}

export function StreamSetup({ matchId, overlayUrl, qrDataUrl, match, canProduce, scores, theirs }: StreamSetupProps) {
  const setup = useSetup(matchId);
  return (
    // Up to the look on the left of a laptop, the rest on the right.
    <div className="mx-auto max-w-3xl space-y-4 xl:grid xl:max-w-none xl:grid-cols-2 xl:items-start xl:gap-4 xl:space-y-0">
      <div className="min-w-0 space-y-4">
        <Step
          n={1}
          title="The link"
          description={`Paste it into your streaming app. The score lies on top of your video and changes after every ball.${match.status === "scheduled" ? " Until the start it shows the teams and the time." : ""}`}
        >
          <TheLink link={overlayUrl} qr={qrDataUrl} />
        </Step>
        <Step n={2} title="Add it to your streaming app">
          <HowTo />
        </Step>
        {canProduce && (
          <Step n={3} title="How it looks" description="The stream changes as soon as you choose.">
            <Read of={setup}>
              <Look match={match} {...setup} />
            </Read>
          </Step>
        )}
      </div>
      <div className="min-w-0 space-y-4">
        {canProduce ? (
          <>
            <Step n={4} title="Sponsors">
              <Read of={setup}>
                <Sponsors match={match} theirs={theirs} {...setup} />
              </Read>
            </Step>
            <Step n={5} title="Does it work?" description="A line on the stream for a minute, so that you know before the first ball.">
              <Test {...setup} />
            </Step>
            <Step title="During the match" description={BY_ITSELF}>
              <Read of={setup}>
                <Alone {...setup} />
              </Read>
              <p className="mt-4 text-sm text-muted-foreground">
                Cards and lines by hand, your own words, and which graphics come by themselves:{" "}
                <Link href={`/overlay/${matchId}/control`} className="font-medium text-link hover:underline">
                  the control room
                </Link>
                .
              </p>
            </Step>
            {scores && (
              <Step title="Who else may run the graphics" description="They choose what the stream shows, and cannot score.">
                <MatchStreamers matchId={matchId} />
              </Step>
            )}
            <Step title="The ground's link" description="Set up once in the streaming app. Then each match is put on it here.">
              <ChannelPicker matchId={matchId} />
            </Step>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            How it looks is chosen here too, by who scores the match or runs its graphics.
          </p>
        )}
        <Card data-step>
          <details className="p-4 sm:p-5">
            <summary className="min-h-6 cursor-pointer">
              <h3 className="inline text-base font-semibold">More</h3>
            </summary>
            <div className="mt-4 space-y-6">
              <OtherLink link={overlayUrl} />
              {canProduce && <ForObs {...setup} />}
            </div>
          </details>
        </Card>
      </div>
    </div>
  );
}

const TEST = "A test";

/** What the stream has, with every tap on its way: it shows at once, and goes back when it did not get there. */
function useSetup(matchId: string) {
  const { doc, last, waiting, loaded, status, send, choose } = useOverlayProducer(matchId);
  const failed = last?.status === "failed" && last.label !== TEST ? last : null;
  useEffect(() => {
    if (failed) toast.error(failed.message ?? "That did not get there. Try again.");
  }, [failed]);
  const now = asSent(doc, last, { waiting });
  return { now, scene: sceneOf({}, now?.scene), last, loaded, down: status === "error", send, choose };
}
type Setup = ReturnType<typeof useSetup>;

/** What the stream has is not known until it was read. */
function Read({ of: { loaded, down }, children }: { of: Setup; children: ReactNode }) {
  if (loaded) return children;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {down ? "No connection. This can be changed once it is back." : "Loading…"}
    </p>
  );
}

function Step({ n, title, description, children }: { n?: number; title: string; description?: string; children: ReactNode }) {
  return (
    <Card data-step>
      <CardHeader
        title={
          <span className="flex items-center gap-3">
            {n !== undefined && (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft font-score text-sm tabular-nums text-primary-soft-foreground">
                {n}
              </span>
            )}
            <span className="text-balance">{title}</span>
          </span>
        }
        description={description}
      />
      <div className="px-4 pb-5 sm:px-5">{children}</div>
    </Card>
  );
}

const never = () => () => undefined;

function TheLink({ link, qr }: { link: string; qr: string | null }) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const canSend = useSyncExternalStore(never, () => typeof navigator.share === "function", () => false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy it. Select the link instead.");
    }
  };
  return (
    <>
      <label htmlFor={id} className="sr-only">
        The link to paste
      </label>
      <Input id={id} readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-sm" />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" className="flex-1 sm:flex-none" onClick={() => void copy()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {canSend && (
          <Button type="button" variant="soft" className="flex-1 sm:flex-none" onClick={() => void navigator.share({ text: link }).catch(() => undefined)}>
            <Send aria-hidden="true" />
            Send
          </Button>
        )}
      </div>
      <p role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </p>
      {qr && (
        <div className="mt-4 flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="The link as a code to scan" width={132} height={132} className="rounded-lg" />
          <p className="text-sm text-muted-foreground">
            Another phone films? Scan this with its camera, and the link is there.
          </p>
        </div>
      )}
    </>
  );
}

function HowTo() {
  const [chosen, setChosen] = useState<StreamToolId | null>(null);
  const laptop = useMediaQuery("(min-width: 1024px)");
  const { id: tool, steps } = STREAM_TOOLS.find((t) => t.id === (chosen ?? (laptop ? "obs" : "prism")))!;
  return (
    <>
      <div role="radiogroup" aria-label="Streaming app" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {STREAM_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tool === t.id}
            onClick={() => setChosen(t.id)}
            className={cn(
              "rounded-xl border p-3 text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              tool === t.id ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-border bg-card hover:bg-accent",
            )}
          >
            <span className="block font-semibold">{t.device}</span>
            <span className="block text-muted-foreground">{t.label}</span>
          </button>
        ))}
      </div>
      <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <details className="mt-4 rounded-xl border border-border p-3 text-sm">
        <summary className="min-h-6 cursor-pointer font-medium">If something looks wrong</summary>
        <dl className="mt-3 space-y-3">
          {TROUBLESHOOTING[tool].map(([problem, fix]) => (
            <div key={problem}>
              <dt className="font-medium">{problem}</dt>
              <dd className="text-muted-foreground">{fix}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

function Look({ match, scene, choose }: Setup & { match: Match }) {
  return (
    <div className="space-y-6">
      <LookPicker value={resolveOverlayTheme(scene.theme)} colours={scene.colours} onPick={(theme, name) => void choose({ type: "SET_THEME", theme }, name)} />
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Colours</h4>
        <ColourPicker value={scene.colours} teams={[match.team1, match.team2]} onPick={(colours, name) => void choose({ type: "SET_COLOURS", colours }, name)} />
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Where the score bar sits</h4>
        <PlacePicker value={scene.layout} onPick={(layout, name) => void choose({ type: "SET_LAYOUT", layout }, name)} />
      </div>
    </div>
  );
}

function Sponsors({ match, theirs, scene, choose }: Setup & { match: Match; theirs: MatchSponsors | null }) {
  // Not read: nothing to compare with.
  const { note, put } = theirs ? streamSponsors(scene.sponsors, theirs.sponsors) : { note: sponsorsOnStream(scene.sponsors.length), put: null };
  const kept = keptBy(match, theirs);
  return (
    <div className="space-y-3 text-sm">
      {theirs && theirs.sponsors.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {theirs.sponsors.map((s) => (
            <li key={s.id} className="flex h-12 w-24 items-center justify-center rounded-lg border border-border bg-white p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.logo_url} alt={s.name} className="max-h-full max-w-full object-contain" />
            </li>
          ))}
        </ul>
      )}
      <p>{note}</p>
      {put && (
        <Button type="button" variant="soft" size="sm" onClick={() => void choose({ type: "SET_SPONSORS", sponsors: put }, "Sponsors")}>
          {scene.sponsors.length ? "Bring them up to date" : "Put them on the stream"}
        </Button>
      )}
      {kept ? (
        <p className="text-muted-foreground">
          Its organisers add the logos on{" "}
          <Link href={`/${kept.scope}s/${kept.id}`} className="font-medium text-link hover:underline">
            {kept.scope === "club" ? "the club's page" : "the tournament's page"}
          </Link>
          , once for all its matches.
        </p>
      ) : (
        <p className="text-muted-foreground">
          Logos belong to a club or a tournament, and this match has neither. A sponsor&apos;s name can be typed in the control room.
        </p>
      )}
    </div>
  );
}

function Test({ now, last, send }: Setup) {
  const [seen, setSeen] = useState<string | null>(null);
  const test = last?.label === TEST && last.id !== seen ? last : null;
  return (
    <div className="space-y-3 text-sm">
      <Button type="button" variant="soft" loading={test?.status === "sending"} onClick={() => void send(testLine(), TEST)}>
        Send a test
      </Button>
      <div role="status" className="space-y-3">
        {test?.status === "failed" && <p className="text-destructive">{`Not sent. ${test.message ?? "Try again."}`}</p>}
        {(test?.status === "sent" || test?.status === "on_air") && (
          <>
            <p>{`Sent. Look for "${TEST_SAYS}" on the stream. It stays for a minute.`}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSeen(test.id);
                // Unless something else is there by now.
                if (now?.strap?.id === test.command.strap?.id) void send({ type: "HIDE_STRAP" }, "The test, taken off");
              }}
            >
              I see it
            </Button>
            <p className="text-muted-foreground">You do not? Step 2 says what helps: If something looks wrong.</p>
          </>
        )}
      </div>
    </div>
  );
}

const ALONE = "Graphics by themselves";

function Alone({ now, choose }: Setup) {
  const which = byThemselves(now);
  return <Checkbox label={ALONE} description={THEY_COME[which]} checked={which !== "none"} onChange={() => void choose(switchThem(now, which === "none"), ALONE)} />;
}

/** The link with what only few need. */
function OtherLink({ link }: { link: string }) {
  const id = useId();
  const [late, setLate] = useState(0);
  const [edges, setEdges] = useState(false);
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1.5">
        <label htmlFor={`${id}-late`} className="block font-medium">
          {MORE.late.title}
        </label>
        <p id={`${id}-why`} className="text-muted-foreground">
          {MORE.late.note}
        </p>
        <select
          id={`${id}-late`}
          aria-describedby={`${id}-why`}
          value={late}
          onChange={(e) => setLate(Number(e.target.value))}
          className="h-11 rounded-xl border border-input bg-card px-3 text-sm"
        >
          {LATE_SECONDS.map((s) => (
            <option key={s} value={s}>
              {s === 0 ? "Not at all" : s === 1 ? "By 1 second" : `By ${s} seconds`}
            </option>
          ))}
        </select>
      </div>
      <Checkbox label={MORE.edges.title} description={MORE.edges.note} checked={edges} onChange={(e) => setEdges(e.target.checked)} />
      {(late > 0 || edges) && <CopyField id={`${id}-link`} label="The link with it" value={linkWith(link, { late, edges })} />}
    </div>
  );
}

function ForObs({ scene: { sound }, loaded, choose }: Setup) {
  return (
    <>
      <Checkbox label={MORE.sound.title} description={MORE.sound.note} disabled={!loaded} checked={sound} onChange={() => void choose({ type: "TOGGLE_AUDIO", audioEnabled: !sound }, MORE.sound.title)} />
      <div className="text-sm">
        <h4 className="font-medium">{MORE.replays.title}</h4>
        <p className="text-muted-foreground">{MORE.replays.note}</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5">
          {OBS_REPLAY_SETUP_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </>
  );
}
