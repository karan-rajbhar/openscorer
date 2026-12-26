"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getMatchSponsors } from "~/app/overlay/sponsor-actions";
import { overlaySponsorItems } from "~/lib/overlay/sponsor-items";
import { sendOverlayCommand } from "./send-command";
import {
  applyOverlayPatch,
  overlayPatchOf,
  type OverlayStateDoc,
} from "~/lib/overlay-state";
import type { ProducerCommand } from "./types";
import { useOverlayStateDoc } from "./use-overlay-state";

export type CommandStatus = "sending" | "sent" | "on_air" | "failed";

export type OverlayCommand = Omit<ProducerCommand, "id" | "timestamp">;

/** Something the producer did. */
export interface Choice {
  /** In words ("Drinks break"). */
  label: string;
  command: OverlayCommand;
  /** When, by this device's clock. */
  at: number;
}

export interface CommandRecord extends Choice {
  id: string;
  status: CommandStatus;
  /** Why it failed. */
  message?: string;
  /** The version of the stream's state that was there as it was sent. */
  seen: number;
}

function newCommandId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Producing a match's overlay: what is on air (`overlay_state`, one
 * listener) and sending commands with honest feedback. A command is
 * "sending", then "sent" once the server stored it, then "on air" once the
 * overlay state names it (the same document the overlay follows), or
 * "failed" with a reason. The demo match keeps its state on this page.
 * `pauseWhenHiddenMs`: see {@link useOverlayStateDoc}.
 */
export function useOverlayProducer(
  matchId: string,
  demo = false,
  pauseWhenHiddenMs: number | null = null,
) {
  const snap = useOverlayStateDoc(matchId, !demo, pauseWhenHiddenMs);
  const [demoDoc, setDemoDoc] = useState<OverlayStateDoc | null>(null);
  const doc = demo ? demoDoc : snap.doc;
  const [last, setLast] = useState<CommandRecord | null>(null);

  // On air once the state names it, also after nobody waited for it any more
  // (adjusted while rendering, not in an effect, so the status and the
  // preview change together).
  if (last && last.status !== "on_air" && doc?.last_command_id === last.id) {
    setLast({ ...last, status: "on_air" });
  }

  // When the stream starts (the first command here, the overlay showing
  // no sponsors ever set), the club's or tournament's sponsor logos are
  // copied in. In the background, without an id: the producer's own
  // command keeps its "on air" confirmation.
  const latest = useRef({ doc, loaded: demo || snap.loaded, last });
  useEffect(() => {
    latest.current = { doc, loaded: demo || snap.loaded, last };
  });
  const seeded = useRef(false);
  const seedSponsors = useCallback(async () => {
    const { doc: current, loaded } = latest.current;
    if (seeded.current || demo || !loaded) return;
    seeded.current = true;
    if (current?.scene.sponsors !== undefined) return;
    try {
      const { sponsors } = await getMatchSponsors(matchId);
      const items = overlaySponsorItems(sponsors, "corner");
      if (!items.length) return;
      await sendOverlayCommand(matchId, {
        type: "SET_SPONSORS",
        sponsors: items,
        timestamp: Date.now(),
      });
    } catch (err) {
      console.error("[overlay] could not copy the sponsors:", err);
    }
  }, [demo, matchId]);

  /** The one nobody has answered yet. */
  const onItsWay = useRef<Promise<unknown> | null>(null);
  const send = useCallback(
    async (command: OverlayCommand, label: string): Promise<boolean> => {
      const id = newCommandId();
      const at = Date.now();
      const payload: ProducerCommand = { ...command, id, timestamp: at };
      const seen = latest.current.doc?.version ?? 0;
      setLast({ id, label, status: "sending", command, at, seen });
      if (demo) {
        const patch = overlayPatchOf(payload, at);
        if (patch) setDemoDoc((d) => applyOverlayPatch(d, patch, id, at));
        return patch !== null;
      }
      const asked = sendOverlayCommand(matchId, payload);
      onItsWay.current = asked;
      const result = await asked;
      if (onItsWay.current === asked) onItsWay.current = null;
      const { last: now } = latest.current;
      // Named by the stream it is there: only its answer got lost.
      const got = result.ok || (now?.id === id && now.status === "on_air");
      setLast((curr) => {
        if (curr?.id !== id || curr.status !== "sending") return curr;
        return got ? { ...curr, status: "sent" } : { ...curr, status: "failed", message: result.message };
      });
      if (got) void seedSponsors();
      return got;
    },
    [demo, matchId, seedSponsors],
  );

  const [waiting, setWaiting] = useState<Choice[]>([]);
  const line = useRef<{ list: Choice[]; goes: boolean }>({ list: [], goes: false });
  /**
   * For what is set, and not put on air for a moment: one after the other,
   * those of one kind as one. Sent at the same time they could arrive the
   * other way round, or one rule be stored over the other. They get there
   * although the page is left.
   */
  const choose = useCallback(
    async (command: OverlayCommand, label: string): Promise<void> => {
      const queue = line.current;
      const wait = (list: Choice[]) => {
        queue.list = list;
        setWaiting(list);
      };
      const same = queue.list.find((w) => w.command.type === command.type);
      wait([
        ...queue.list.filter((w) => w !== same),
        {
          command: { ...same?.command, ...command, ...(command.auto && { auto: { ...same?.command.auto, ...command.auto } }) },
          label,
          at: Date.now(),
        },
      ]);
      if (queue.goes) return;
      queue.goes = true;
      if (onItsWay.current) await onItsWay.current;
      while (queue.list.length) {
        const [next, ...rest] = queue.list as [Choice, ...Choice[]];
        wait(rest);
        // Refused, they all go back: what one sees is what is there.
        if (!(await send(next.command, next.label))) wait([]);
      }
      queue.goes = false;
    },
    [send],
  );

  const retry = useCallback(() => {
    if (last) void send(last.command, last.label);
  }, [last, send]);

  return {
    doc,
    /** Whether the state has been read at least once. */
    loaded: demo || snap.loaded,
    /** The listener's connection (the demo match has none). */
    status: demo ? ("connected" as const) : snap.status,
    last,
    send,
    /** What was chosen and is sent once the one before is there (`asSent` shows it). */
    waiting,
    choose,
    retry,
  };
}
