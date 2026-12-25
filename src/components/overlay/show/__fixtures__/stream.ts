/**
 * A page that shows a match's stream, without the page: it is told what
 * changes and when, and runs the show whenever that asks to be run.
 */

import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import {
  applyOverlayPatch,
  overlayPatchOf,
  type OverlayCommandInput,
  type OverlayStateDoc,
} from "~/lib/overlay-state";
import type { LiveMatchState } from "../../types";
import { runShow, type ShowMemory, type ShowOnAir, type ShowStep } from "../director";
import type { ShowInput } from "../types";

/** What is on air, in a word per place: "wicket", "batting card (2)" ... */
export function wordsOf(onAir: ShowOnAir): string {
  const { sting, strap, card, view } = onAir;
  return [
    sting && `sting:${sting.kind ?? sting.type}`,
    card !== "none" && `card:${card}`,
    view && `view:${view}`,
    strap && `strap:${strap.type}`,
  ]
    .filter(Boolean)
    .join(" ");
}

export class Stream {
  onAir!: ShowOnAir;
  replays: ShowStep["replays"] = [];
  memory: ShowMemory | null = null;
  private next: number | null = null;

  constructor(
    public input: ShowInput,
    public now: number,
    /** Told whenever something is decided, and whether only time had passed. */
    private readonly watch: (stream: Stream, byTime: boolean) => void = () => {},
  ) {
    this.run();
  }

  private run(byTime = false) {
    const step = runShow(this.memory, this.input, this.now);
    if (step.next !== null && step.next <= this.now) throw new Error("asks to be run at once, for ever");
    this.memory = step.memory;
    this.onAir = step.onAir;
    this.next = step.next;
    this.replays.push(...step.replays);
    this.watch(this, byTime);
  }

  /** Time goes on to `at`. */
  until(at: number) {
    while (this.next !== null && this.next <= at) {
      this.now = this.next;
      this.run(true);
    }
    this.now = at;
  }

  wait = (seconds: number) => this.until(this.now + seconds * 1000);

  /** Something changes now. */
  set(change: Partial<ShowInput>) {
    this.input = { ...this.input, ...change };
    this.run();
  }

  /** The live row changes now: `ball` when it is the ball log that does. */
  row(over: Partial<LiveMatchState>, ball = true) {
    const at = new Date(this.now - this.input.delayMs).toISOString();
    this.set({ state: { ...this.input.state, events: [], ...over, updated_at: at, ...(ball && { last_change_at: at }) } });
  }

  /** The producer sends a command now. */
  send(cmd: OverlayCommandInput) {
    this.set({ doc: applyOverlayPatch(this.input.doc, overlayPatchOf(cmd, this.now)!, null, this.now) });
  }

  /** Another page, opened now on the same match. */
  reloaded = (watch?: (stream: Stream, byTime: boolean) => void) => new Stream(this.input, this.now, watch);

  get words() {
    return wordsOf(this.onAir);
  }
}

export const noProducer: OverlayStateDoc | null = null;

export const inputOf = (state: LiveMatchState, over: Partial<ShowInput> = {}): ShowInput => ({
  state,
  match: DEMO_MATCH_DETAILS,
  doc: noProducer,
  snapshots: null,
  ballsPerOver: 6,
  delayMs: 0,
  ...over,
});
