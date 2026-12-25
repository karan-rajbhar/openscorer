"use client";

/**
 * The overlay's producer state on the client:
 *
 * - {@link useOverlayStateDoc}: one listener on `overlay_state/{matchId}`
 *   (1 read on load, 1 per producer command), never paused but in the phone
 *   app (OBS may report a source on air as hidden).
 * - {@link useOverlayLayers}: what is on air besides the score. The stream's
 *   director says it (`show/director.ts`: the producer's own graphics first,
 *   then the moments of the match, then the show between them); the hook keeps
 *   its one timer, plays the sounds and passes on the replays (OBS bridge).
 *
 * The OBS overlay and the control room's preview both use them, so the
 * preview shows what the overlay received, not what the producer clicked, and
 * what comes by itself at the same moment.
 */

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef, useState } from "react";
import { getFirebaseDb } from "~/lib/firebase/client";
import { watchDoc, type DocWatchStatus } from "~/lib/firebase/realtime";
import type { Match } from "~/lib/match-types";
import {
  OVERLAY_STATE_COLLECTION,
  parseOverlayState,
  sceneAt,
  sceneOf,
  type HoldMode,
  type OverlayScene,
  type OverlayStateDoc,
  type SceneUrlParams,
} from "~/lib/overlay-state";
import { ServerClock } from "./show/clock";
import {
  NOTHING_ON_AIR,
  runShow,
  withNothingUp,
  type ReplayRequest,
  type ShowMemory,
  type ShowOnAir,
} from "./show/director";
import { playStingSound } from "./stings";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  OverlaySnapshots,
  PresentationCardType,
} from "./types";
import { showsTables, useTables } from "./use-tables";

export type { ReplayRequest };

export interface OverlayStateSnapshot {
  doc: OverlayStateDoc | null;
  /** The first snapshot has arrived (the doc may still be missing). */
  loaded: boolean;
  status: DocWatchStatus | "idle";
}

const IDLE: OverlayStateSnapshot = { doc: null, loaded: false, status: "idle" };

/**
 * Follow `overlay_state/{matchId}`; `enabled: false` attaches nothing.
 * `pauseWhenHiddenMs`: listens anew after so long out of sight. A phone in a
 * pocket loses its connection, and nobody tells it.
 */
export function useOverlayStateDoc(
  matchId: string,
  enabled: boolean,
  pauseWhenHiddenMs: number | null = null,
): OverlayStateSnapshot {
  const [snap, setSnap] = useState<OverlayStateSnapshot>(IDLE);
  useEffect(() => {
    if (!enabled) return;
    return watchDoc<Record<string, unknown>>(
      getFirebaseDb(),
      OVERLAY_STATE_COLLECTION,
      matchId,
      {
        next: (data) =>
          setSnap((s) => ({
            ...s,
            doc: parseOverlayState(data),
            loaded: true,
          })),
        status: (status) => setSnap((s) => ({ ...s, status })),
      },
      {
        pauseWhenHiddenMs,
        // What this device has stored was on air the last time.
        stored: () => undefined,
      },
    );
  }, [matchId, enabled, pauseWhenHiddenMs]);
  return enabled ? snap : IDLE;
}

export interface OverlayLayers {
  scene: OverlayScene;
  sting: ActiveEventSting | null;
  strap: ActiveLowerThirdStrap | null;
  /** One of card, view and strap, and none beside a sting: the producer's own, else what came by itself. */
  card: PresentationCardType;
  view?: BroadcastViewId | null;
  /** The tournament's data, for the cards that show it. */
  snapshots?: OverlaySnapshots | null;
  /** Holding while the score is corrected. */
  hold?: HoldMode | null;
}

export interface OverlayLayersOptions {
  doc: OverlayStateDoc | null;
  /** Whether `doc` is the stored state yet (false before the first read). */
  loaded?: boolean;
  /** The link's starting settings (`?theme=&layout=&sponsor=`). */
  params?: SceneUrlParams;
  /** Latest score: nothing is on air without one. */
  state: LiveMatchState | null;
  /**
   * The match, read again when it changes. A page that leaves it out does not
   * show by itself what needs it (the teams, the player of the match).
   */
  match?: Match | null;
  /**
   * Server clock (ms) when the page was rendered: every graphic goes by the
   * server's time.
   */
  serverNow?: number;
  /** How long `state` is held back (`?delay=`, ms): the show runs so far behind too. */
  delayMs?: number;
  /** Never play sounds (previews). */
  muted?: boolean;
  /** The match's balls per over (`ballsPerOverOf`). */
  ballsPerOver?: number;
  /** Replays the automatic rules ask for (the OBS overlay only). */
  onReplay?: (item: ReplayRequest) => void;
}

export interface OverlayLayersResult extends OverlayLayers, Pick<ShowOnAir, "automatic" | "soon"> {
  /** Takes off what goes by itself, on this page only. */
  dismiss: () => void;
}

export function useOverlayLayers({
  doc,
  loaded = true,
  params = {},
  state,
  match,
  serverNow,
  delayMs = 0,
  muted = false,
  ballsPerOver = 6,
  onReplay,
}: OverlayLayersOptions): OverlayLayersResult {
  const [clock] = useState(() => new ServerClock(serverNow));
  const memory = useRef<ShowMemory | null>(null);
  const [{ at, onAir }, setRun] = useState({ at: -Infinity, onAir: NOTHING_ON_AIR });
  const [asked, askAgain] = useReducer((n: number) => n + 1, 0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const snapshots = useTables(state, loaded ? (doc?.snapshots ?? null) : undefined, showsTables(onAir.view) || showsTables(onAir.soon?.view));

  /** The show as it is now; the time to ask again, from now. */
  const run = useEffectEvent((state: LiveMatchState): number | null => {
    if (doc) clock.notBefore(doc.at);
    if (state.updated_at && clock.hears(Date.parse(state.updated_at), delayMs)) memory.current = null;
    const now = clock.now();
    const own = doc?.strap && doc.strap.id === dismissed ? { ...doc, strap: null } : doc;
    const before = memory.current?.sting?.sting.id;
    const show = runShow(memory.current, { state, match, doc: own, snapshots, ballsPerOver, delayMs }, now);
    memory.current = show.memory;
    setRun({ at: now, onAir: show.onAir });
    const { sting } = show.onAir;
    const { sound, volume } = sceneOf({}, doc?.scene);
    if (sting && sting.id !== before && sound && !muted) playStingSound(sting.type, volume);
    for (const replay of show.replays) onReplay?.(replay);
    return show.next && show.next - now;
  });
  // Before the picture is painted: what comes with a ball comes with its score.
  useLayoutEffect(() => {
    const wait = loaded && state ? run(state) : null;
    if (wait === null) return;
    const timer = setTimeout(askAgain, wait);
    return () => clearTimeout(timer);
  }, [loaded, state, match, doc, snapshots, ballsPerOver, delayMs, dismissed, asked]);

  const scene = sceneAt(sceneOf(params, doc?.scene), at);
  const strapId = doc?.strap?.id ?? null;
  return {
    scene,
    ...onAir,
    snapshots: snapshots ?? null,
    hold: scene.hold,
    dismiss: useCallback(() => {
      memory.current = memory.current && withNothingUp(memory.current);
      setDismissed(strapId);
      askAgain();
    }, [strapId]),
  };
}
