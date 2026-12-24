import { useQuery } from "@tanstack/react-query";
import { SLOW } from "@/data/list-query";
import { read } from "@/data/pages";
import { auctionOf } from "~/lib/auction/parse";
import { AUCTIONS } from "~/lib/auction/types";
import { createClient, getFirebaseDb } from "~/lib/firebase/client";
import { readDoc } from "~/lib/firebase/realtime";
import { entryKey } from "./entry";

/** What the tournament is called by now, and whose club it is of. The auction keeps the name it began with. */
const readHost = (id: string) => read<{ name: string; club_id: string | null }>(createClient().from("tournaments").select("name, club_id").eq("id", id).maybeSingle());

export const useHost = (id: string) => useQuery({ queryKey: [...entryKey(id), "host"], queryFn: () => readHost(id), ...SLOW });

/** What a player's own form needs of the auction: two documents, and not the four that the board follows. */
export const useRegister = (id: string) =>
  useQuery({
    queryKey: [...entryKey(id), "register"],
    queryFn: async () => {
      const [host, doc] = await Promise.all([readHost(id), readDoc(getFirebaseDb(), AUCTIONS, id)]);
      const auction = doc && auctionOf({ ...doc, id });
      return host && auction ? { name: host.name, over: auction.status === "finished", open: auction.registration_open } : null;
    },
  });
