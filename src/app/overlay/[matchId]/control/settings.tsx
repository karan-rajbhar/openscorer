"use client";

/** What is set up before a match and seldom touched in it: what comes by itself, the look, the sponsors, sound, and holding the score. */

import { useId, useState } from "react";
import { AUTO_RULE_GROUPS, AUTO_RULE_LABELS, type AutoRuleId } from "~/components/overlay/auto-graphics";
import { ColourPicker, LookPicker, PlacePicker } from "~/components/overlay/look-pickers";
import { resolveOverlayTheme } from "~/components/overlay/overlay-themes";
import type { Match } from "~/lib/match-types";
import {
  automaticRules,
  autoRulesIn,
  isAutomatic,
  isReplayRule,
  manualAutoRules,
  sponsorsFromLines,
  type AutoRule,
  type HoldMode,
  type OverlayScene,
  type OverlayStateDoc,
} from "~/lib/overlay-state";
import { BY_ITSELF, REPLAYS_NEED, ruleWords } from "~/lib/overlay/choices";
import { sponsorsOnStream } from "~/lib/overlay/sponsor-items";
import { cn } from "~/lib/utils";
import { ON_AIR, Panel, PICKED, QUIET, SELECTED, TYPED, type Send } from "./parts";

const RULE_SECONDS = [3, 4, 5, 6, 8, 10, 15, 20, 30, 45];

/** `doc` null: nothing was set yet. */
export function Automatic({ doc, scene, send }: { doc: OverlayStateDoc | null; scene: OverlayScene; send: Send }) {
  const id = useId();
  const rules = autoRulesIn(doc);
  const all = isAutomatic(doc);
  const none = Object.entries(rules).every(([rule, { on }]) => isReplayRule(rule) || !on);
  const [replayScene, setReplayScene] = useState<string | null>(null);
  const replays = replayScene ?? scene.replayScene;
  const change = (rule: AutoRuleId, to: Partial<AutoRule>, said: string) =>
    void send({ type: "SET_AUTO", auto: { ...rules, [rule]: { ...rules[rule]!, ...to } } }, `${AUTO_RULE_LABELS[rule]}: ${said}`);
  return (
    <Panel title="Graphics by themselves" hint={BY_ITSELF}>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={all} className={all ? SELECTED : QUIET} onClick={() => void send({ type: "SET_AUTO", auto: automaticRules(rules) }, "Graphics by themselves")}>
          All of them
        </button>
        <button type="button" aria-pressed={none} className={none ? SELECTED : QUIET} onClick={() => void send({ type: "SET_AUTO", auto: manualAutoRules(rules) }, "No graphics by themselves")}>
          None, I run them
        </button>
      </div>
      {AUTO_RULE_GROUPS.map(({ title, ids }) => {
        const replay = ids.every(isReplayRule);
        return (
          <fieldset key={title} className="mt-4">
            <legend className="mb-1 text-sm font-semibold text-slate-200">{title}</legend>
            {replay && <p className="mb-1 text-sm text-slate-400">{REPLAYS_NEED} See Stream setup.</p>}
            <ul>
              {ids.map((rule) => (
                <Rule key={rule} id={rule} rule={rules[rule]!} onChange={(to, said) => change(rule, to, said)} />
              ))}
            </ul>
            {replay && (
              <form
                className="mt-2 flex flex-wrap items-center gap-2 text-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send({ type: "SET_REPLAY_SCENE", replayScene: replays }, replays.trim() ? `Replay scene: ${replays.trim()}` : "Replays: save clips only").then((got) => got && setReplayScene(null));
                }}
              >
                <label htmlFor={`${id}-scene`} className="text-slate-300">
                  The scene in OBS that shows them
                </label>
                <div className="flex w-full gap-2">
                  <input id={`${id}-scene`} value={replays} maxLength={80} onChange={(e) => setReplayScene(e.target.value)} placeholder="Replay" autoCorrect="off" className={TYPED} />
                  <button type="submit" className={QUIET}>
                    Save
                  </button>
                </div>
              </form>
            )}
          </fieldset>
        );
      })}
    </Panel>
  );
}

function Rule({ id, rule, onChange }: { id: AutoRuleId; rule: AutoRule; onChange: (to: Partial<AutoRule>, said: string) => void }) {
  const own = useId();
  const { title, note } = ruleWords(id);
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 border-b border-white/5 py-1 text-sm text-slate-200 last:border-b-0">
      <label className="flex min-w-0 flex-1 items-center gap-3">
        <input type="checkbox" checked={rule.on} onChange={(e) => onChange({ on: e.target.checked }, e.target.checked ? "by itself" : "by hand")} className="h-4 w-4 shrink-0 accent-white" data-rule={id} />
        <span className="min-w-0">
          {title}
          {note && <span className="block text-slate-400">{note}</span>}
        </span>
      </label>
      <label htmlFor={own} className="sr-only">
        {title}: how long
      </label>
      <select id={own} value={rule.seconds} onChange={(e) => onChange({ seconds: Number(e.target.value) }, `${e.target.value} seconds`)} className={PICKED}>
        {[...new Set([...RULE_SECONDS, rule.seconds])]
          .sort((a, b) => a - b)
          .map((s) => (
            <option key={s} value={s}>
              {s} s
            </option>
          ))}
      </select>
    </li>
  );
}

const HOLDS: Array<{ id: HoldMode; label: string; hint: string }> = [
  { id: "card", label: "Say so", hint: '"Score being updated"' },
  { id: "clean", label: "No graphics", hint: "Only the camera" },
  { id: "black", label: "Black", hint: "Over the whole picture" },
];
export const holdName = (hold: HoldMode) => HOLDS.find((h) => h.id === hold)!.label;

export function Hold({ scene, send }: { scene: OverlayScene; send: Send }) {
  return (
    <Panel title="Hold the score" hint="While a mistake is put right, the stream keeps the score it had.">
      <div className="grid grid-cols-2 gap-2">
        {HOLDS.map((h) => (
          <button key={h.id} type="button" aria-pressed={scene.hold === h.id} className={cn(scene.hold === h.id ? ON_AIR : QUIET, "flex-col items-start text-left")} onClick={() => void send({ type: "SET_HOLD", hold: h.id }, `Hold: ${h.label}`)}>
            {h.label}
            <span className="text-xs font-normal text-slate-400">{h.hint}</span>
          </button>
        ))}
        <button type="button" disabled={!scene.hold} className={QUIET} onClick={() => void send({ type: "SET_HOLD", hold: null }, "The score goes on")}>
          Let it go on
        </button>
      </div>
    </Panel>
  );
}

/** The app's own parts, in its dark colours. */
const DARK = "dark text-foreground";

export function Look({ scene, match, send }: { scene: OverlayScene; match: Match | null; send: Send }) {
  const id = useId();
  return (
    <>
      <Panel title="How it looks" hint="The stream changes as soon as you choose.">
        <div className={cn(DARK, "space-y-5")}>
          <LookPicker value={resolveOverlayTheme(scene.theme)} colours={scene.colours} onPick={(theme, name) => void send({ type: "SET_THEME", theme }, `Look: ${name}`)} />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Colours</h3>
            <ColourPicker value={scene.colours} teams={[match?.team1, match?.team2]} onPick={(colours, name) => void send({ type: "SET_COLOURS", colours }, `Colours: ${name}`)} />
          </div>
        </div>
      </Panel>
      <Panel title="The score bar">
        <div className={DARK}>
          <PlacePicker value={scene.layout} onPick={(layout, name) => void send({ type: "SET_LAYOUT", layout }, `Score bar: ${name.toLowerCase()}`)} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor={`${id}-lift`} className="text-slate-300">
            Higher up from the bottom edge
          </label>
          <select
            id={`${id}-lift`}
            value={scene.marginOffsetPx}
            onChange={(e) => void send({ type: "SET_MARGIN_OFFSET", marginOffsetPx: Number(e.target.value) }, `Score bar: ${e.target.value} px up`)}
            className={PICKED}
          >
            {[...new Set([0, 16, 32, 48, 64, 96, scene.marginOffsetPx])]
              .sort((a, b) => a - b)
              .map((px) => (
                <option key={px} value={px}>
                  {px === 0 ? "No" : `${px} px`}
                </option>
              ))}
          </select>
        </div>
        <button type="button" className={`${QUIET} mt-3`} onClick={() => void send({ type: "TOGGLE_BUG", visible: !scene.showBug }, scene.showBug ? "Score bar hidden" : "Score bar shown")}>
          {scene.showBug ? "Hide the score bar" : "Show the score bar"}
        </button>
      </Panel>
    </>
  );
}

export function Sponsors({ scene, send }: { scene: OverlayScene; send: Send }) {
  const id = useId();
  // What was typed; until then what is on the stream (the club's sponsors, copied in as it starts).
  const [names, setNames] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const said = names ?? scene.sponsors.map((s) => s.name).join("\n");
  const lineSaid = line ?? scene.sponsor;
  return (
    <Panel title="Sponsors" hint={sponsorsOnStream(scene.sponsors.length)}>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const sponsors = sponsorsFromLines(said, scene.sponsors);
          void send({ type: "SET_SPONSORS", sponsors }, sponsors.length ? "Sponsors" : "Sponsors, taken off").then((got) => got && setNames(null));
        }}
      >
        <label htmlFor={`${id}-names`} className="block text-sm text-slate-300">
          Sponsors taking turns in the corner, one per line
        </label>
        <textarea id={`${id}-names`} rows={3} value={said} onChange={(e) => setNames(e.target.value)} className={`${TYPED} py-2`} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={QUIET}>
            Save sponsors
          </button>
          <button type="button" disabled={scene.sponsors.length < 2} className={QUIET} onClick={() => void send({ type: "NEXT_SPONSOR" }, "Next sponsor")}>
            Next sponsor now
          </button>
        </div>
      </form>
      <form
        className="mt-4 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send({ type: "SET_SPONSOR", sponsorText: lineSaid }, lineSaid.trim() ? "Sponsor line" : "Sponsor line, taken off").then((got) => got && setLine(null));
        }}
      >
        <label htmlFor={`${id}-line`} className="block text-sm text-slate-300">
          A sponsor&apos;s line on the score bar
        </label>
        <div className="flex gap-2">
          <input id={`${id}-line`} value={lineSaid} maxLength={80} onChange={(e) => setLine(e.target.value)} placeholder="Presented by Smith Builders" className={TYPED} />
          <button type="submit" className={QUIET}>
            Save
          </button>
        </div>
      </form>
    </Panel>
  );
}

export function Sound({ scene, send }: { scene: OverlayScene; send: Send }) {
  const id = useId();
  const [moved, setMoved] = useState<number | null>(null);
  const volume = moved ?? Math.round(scene.volume * 100);
  const set = (e: React.SyntheticEvent<HTMLInputElement>) => {
    const to = Number(e.currentTarget.value);
    void send({ type: "TOGGLE_AUDIO", audioVolume: to / 100 }, `Volume ${to}%`).then((got) => got && setMoved(null));
  };
  return (
    <Panel title="Sound" hint="With a four, a six or a wicket. In OBS, tick Control audio via OBS.">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" aria-pressed={scene.sound} className={scene.sound ? SELECTED : QUIET} onClick={() => void send({ type: "TOGGLE_AUDIO", audioEnabled: !scene.sound }, scene.sound ? "Sound off" : "Sound on")}>
          {scene.sound ? "Sound on" : "Sound off"}
        </button>
        <label htmlFor={`${id}-volume`} className="text-sm text-slate-300">
          Volume
        </label>
        <input id={`${id}-volume`} type="range" min={0} max={100} step={10} value={volume} onChange={(e) => setMoved(Number(e.target.value))} onPointerUp={set} onKeyUp={set} className="w-40 accent-white" />
      </div>
    </Panel>
  );
}
