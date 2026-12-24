"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  keepMyPlayers,
  keptMyPlayers,
  MY_PLAYERS_FRESH_MS,
  onMyPlayersNoted,
  type MyPlayer,
} from "~/lib/my-players";
import { lookUpMyPlayers } from "~/lib/player-lookup";

const NOBODY: MyPlayer[] = [];

/**
 * The people the signed-in user's teams are made of, for the "add a
 * player" boxes: the device's copy at once (so they are there on a weak
 * signal, or none), read again from the server behind it when that copy is
 * older than a few hours. One read for every box on the screen. Call it
 * from what shows only after the page has loaded (a dialog, an opened
 * box): the copy is read from the device's storage.
 */
export function useMyPlayers(uid: string | null | undefined): MyPlayer[] {
  const queryClient = useQueryClient();
  // A player this device just added (`noteMyPlayers`) shows at once, and one
  // it let go of (`forgetMyPlayer`) is gone, also while no box was here to hear.
  useEffect(() => {
    if (!uid) return;
    const show = () => {
      const kept = keptMyPlayers(uid);
      const shown = queryClient.getQueryState(["myPlayers", uid]);
      // Not a copy from an earlier read: a full storage kept no later one.
      if (!kept || (shown?.dataUpdatedAt ?? 0) - kept.at > 60_000) return;
      // (As old as the read it came from: the server is still asked when
      // that is due.)
      queryClient.setQueryData(["myPlayers", uid], kept.players, {
        updatedAt: kept.at,
      });
    };
    show();
    return onMyPlayersNoted(show);
  }, [uid, queryClient]);
  const { data } = useQuery({
    queryKey: ["myPlayers", uid ?? ""],
    enabled: Boolean(uid),
    queryFn: async () => {
      const players = await lookUpMyPlayers();
      if (uid) keepMyPlayers(uid, players);
      return players;
    },
    // The device's copy stands in until the server answers, and instead
    // of it while that copy is fresh.
    initialData: () => (uid ? keptMyPlayers(uid)?.players : undefined),
    initialDataUpdatedAt: () => (uid ? keptMyPlayers(uid)?.at : undefined),
    staleTime: MY_PLAYERS_FRESH_MS,
    gcTime: MY_PLAYERS_FRESH_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return data ?? NOBODY;
}
