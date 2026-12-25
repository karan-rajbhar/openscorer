"use client";

/**
 * What a producer puts on the picture by hand, and what is on it: the keys of
 * `~/lib/overlay/desk`, the same as on the app's remote, and words of one's own.
 */

import { useId, useState, type ReactNode } from "react";
import { Send as SendIcon } from "lucide-react";
import { useAim } from "~/components/auction/use-aim";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { FULL_MS, KIND_SAYS, lineCommand, type deskOf, type DeskKey, type OnAir } from "~/lib/overlay/desk";
import type { OverlayScene } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { KindDrawing, ON_AIR, Panel, PICKED, PRIMARY, QUIET, TYPED, type Send } from "./parts";

/** One thing on the picture, and the key that takes it off. */
export function OnAirRow({
  what,
  name,
  note,
  off,
  onOff,
}: {
  what: string;
  name: string;
  note?: string | null;
  off?: string;
  onOff?: () => void;
}) {
  // The one above goes by itself, and this one is under the mouse.
  const { onPressIn, mayGo } = useAim(what + name);
  return (
    <li
      className={cn(
        "flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-1.5",
        onOff ? "bg-red-500/10" : "bg-black/30",
      )}
    >
      <span className="min-w-0 wrap-anywhere">
        <span className="text-slate-400">{what} </span>
        {name}
        {note && <span className="block text-slate-400">{note}</span>}
      </span>
      {onOff && (
        <button
          type="button"
          className="shrink-0 rounded-md px-2 py-1 text-white underline-offset-2 hover:underline"
          onPointerDown={onPressIn}
          onClick={() => mayGo() === "go" && onOff()}
        >
          {off}
        </button>
      )}
    </li>
  );
}

/** What becomes of it, in words. */
export function whatNow({ words, why, ends, byItself }: OnAir, now: number): string {
  if (words) return `"${words}"`;
  if (why) return `Not shown: ${why}`;
  if (byItself) return "By itself, for some seconds";
  return ends === null ? "Stays until you take it off" : `Goes in ${Math.ceil((ends - now) / 1000)} s`;
}

/** How long what is put up stays there. */
export interface Stay {
  /** Until it is taken off. */
  put: boolean;
  /** A line, else. */
  seconds: number;
}
export const lineMs = ({ put, seconds }: Stay) => (put ? null : seconds * 1000);
const LINE_SECONDS = [5, 8, 10, 15, 30];

/** A heading in the middle of its first row of keys. */
const BESIDE = "text-sm/4.5 @min-[52.5rem]:flex @min-[52.5rem]:min-h-11 @min-[52.5rem]:items-center";

/** Every key always, in the same place: what has nothing to show is grey and says why. */
export function ByHand({
  groups,
  stay,
  onStay,
  onPress,
  under = {},
}: {
  groups: ReturnType<typeof deskOf>;
  stay: Stay;
  onStay: (stay: Stay) => void;
  onPress: (key: DeskKey) => void;
  /** What stands under the keys of a group, by its id. */
  under?: Record<string, ReactNode>;
}) {
  const id = useId();
  return (
    <Panel title="Put on the picture">
      {/* What the drawings on the keys mean, with how long each stays. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-300">
        <p className="flex items-center gap-2">
          <KindDrawing kind="full" />
          <span>
            {KIND_SAYS.full}, for {FULL_MS / 1000} seconds
          </span>
        </p>
        <p className="flex items-center gap-2">
          <KindDrawing kind="line" />
          <label htmlFor={`${id}-line`}>{KIND_SAYS.line}, for</label>
          <select
            id={`${id}-line`}
            value={stay.seconds}
            onChange={(e) => onStay({ ...stay, seconds: Number(e.target.value) })}
            className={PICKED}
          >
            {LINE_SECONDS.map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </p>
        <p className="flex items-center gap-2">
          <KindDrawing kind="moment" />
          {KIND_SAYS.moment}
        </p>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={stay.put}
            onChange={(e) => onStay({ ...stay, put: e.target.checked })}
            className="h-4 w-4 accent-white"
          />
          Leave it there until I take it off
        </label>
      </div>
      {/* On a phone the groups are a long way apart. */}
      <nav aria-label="Groups" className="no-scrollbar -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 pb-1 sm:hidden">
        {groups.map((g) => (
          <a key={g.id} href={`#desk-${g.id}`} className={`${QUIET} shrink-0`}>
            {g.title}
          </a>
        ))}
      </nav>
      <div className="@container mt-4 space-y-4">
        {groups.map((group) => (
          <section key={group.id} id={`desk-${group.id}`} aria-labelledby={`${id}-${group.id}`} className="scroll-mt-20 space-y-2">
            {group.parts.map((part) => (
              // The heading stands beside its keys as soon as four of them have room there too.
              <div key={part.title} className="grid gap-x-2 gap-y-1.5 @min-[52.5rem]:grid-cols-[5.5rem_minmax(0,1fr)]">
                {part.title ? (
                  <h4 className={`${BESIDE} text-slate-400`}>{part.title}</h4>
                ) : (
                  <h3 id={`${id}-${group.id}`} className={`${BESIDE} font-semibold text-slate-200`}>
                    {group.title}
                  </h3>
                )}
                {/* No narrower than the longest label and the longest reason, each in one line. */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11.25rem),1fr))] gap-1.5">
                  {part.keys.map((key) => (
                    <Key key={key.id} of={key} onPress={() => onPress(key)} />
                  ))}
                </div>
              </div>
            ))}
            {under[group.id] && <div className="@min-[52.5rem]:pl-24">{under[group.id]}</div>}
          </section>
        ))}
      </div>
    </Panel>
  );
}

/**
 * As high with a second line as without one: a reason comes and goes with a
 * ball, and the keys below are to stay under the mouse. A grey key's reason is
 * not grey: it is there to be read.
 */
function Key({ of: { id, name, label, who, kind, shortcut, why, hide }, onPress }: { of: DeskKey; onPress: () => void }) {
  // Gone by itself just as it was to be taken off, it must not go up again.
  const { onPressIn, mayGo } = useAim(hide ? "off" : "on");
  const off = !hide && why !== null;
  const note = hide ? "On the picture: take it off" : (why ?? who);
  return (
    <button
      id={`key-${id}`}
      type="button"
      disabled={off}
      aria-pressed={hide !== null}
      aria-keyshortcuts={shortcut ?? undefined}
      onPointerDown={onPressIn}
      onClick={() => mayGo() === "go" && onPress()}
      className={cn(
        hide ? ON_AIR : QUIET,
        "h-11 flex-col items-stretch gap-0 px-2 py-0 text-left leading-4.5 disabled:border-white/5 disabled:bg-transparent disabled:opacity-100",
      )}
    >
      <span className="flex items-center gap-1.5">
        <span className={cn("min-w-0 flex-1 truncate", off && "text-slate-500")}>
          {label}
          <span className="sr-only">
            {name.slice(label.length)}. {KIND_SAYS[kind]}.
          </span>
        </span>
        {shortcut && (
          <kbd aria-hidden="true" className="hidden font-mono text-xs text-slate-500 sm:inline">
            {shortcut}
          </kbd>
        )}
        <span title={KIND_SAYS[kind]} className={cn("shrink-0", off ? "text-slate-600" : "text-slate-400")}>
          <KindDrawing kind={kind} />
        </span>
      </span>
      {note && (
        <span title={note} className="truncate text-xs/3.5 font-normal text-slate-400">
          {note}
        </span>
      )}
    </button>
  );
}

const FORMS = [
  { id: "line", label: "A line above the score" },
  { id: "single", label: "In place of the score bar" },
  { id: "double", label: "A title with text under it" },
  { id: "baseline", label: "A thin line under the score" },
] as const;
type Form = (typeof FORMS)[number]["id"];

const own = (form: Form, title: string, text: string, ms: number | null): OverlayCommand => {
  const command = lineCommand(form === "line" ? "custom" : "message", ms, title);
  return {
    ...command,
    strap: {
      ...command.strap!,
      ...(form === "line" ? { badge: "Notice" } : { form }),
      ...(form === "double" && text.trim() ? { subtitle: text.trim() } : {}),
    },
  };
};

/** A line of one's own, and a text that runs along the bottom. */
export function OwnWords({ scene, stay, send }: { scene: OverlayScene; stay: Stay; send: Send }) {
  const id = useId();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [form, setForm] = useState<Form>("line");
  // What was typed; until then what is on the stream.
  const [typed, setTyped] = useState<string | null>(null);
  const running = typed ?? scene.tickerText;
  const runs = scene.tickerVisible && scene.tickerText !== "";
  return (
    <Panel title="Your own words">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          // Not sent, it is still there to send again.
          void send(own(form, title, text, lineMs(stay)), `"${title.trim()}"`).then((got) => {
            if (!got) return;
            setTitle((now) => (now === title ? "" : now));
            setText((now) => (now === text ? "" : now));
          });
        }}
      >
        <label htmlFor={`${id}-title`} className="block text-sm text-slate-300">
          What it says
        </label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          placeholder="Play resumes at 3:30"
          className={TYPED}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor={`${id}-form`} className="text-slate-300">
            Shown as
          </label>
          <select id={`${id}-form`} value={form} onChange={(e) => setForm(e.target.value as Form)} className={PICKED}>
            {FORMS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        {form === "double" && (
          <>
            <label htmlFor={`${id}-text`} className="block text-sm text-slate-300">
              The text under it
            </label>
            <textarea id={`${id}-text`} rows={2} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} className={`${TYPED} py-2`} />
          </>
        )}
        <button type="submit" disabled={!title.trim()} className={PRIMARY}>
          <SendIcon className="h-4 w-4" aria-hidden="true" />
          Show it
        </button>
      </form>
      <form
        className="mt-5 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send({ type: "TOGGLE_TICKER", visible: true, tickerText: running }, "Running text").then((got) => got && setTyped(null));
        }}
      >
        <label htmlFor={`${id}-running`} className="block text-sm text-slate-300">
          Text that runs along the bottom
        </label>
        <input
          id={`${id}-running`}
          value={running}
          maxLength={200}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Next match: Saturday 10 am at Riverside"
          className={TYPED}
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={runs ? ON_AIR : QUIET} disabled={!running.trim()}>
            {runs ? "Change it" : "Run it"}
          </button>
          {runs && (
            <button type="button" className={QUIET} onClick={() => void send({ type: "TOGGLE_TICKER", visible: false }, "Running text, taken off")}>
              Take it off
            </button>
          )}
        </div>
      </form>
    </Panel>
  );
}
