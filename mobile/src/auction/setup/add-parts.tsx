import { Check } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { requestIds } from "@/data/one-request";
import { useSend } from "@/tournaments/send";
import { Button } from "@/ui/button";
import { List } from "@/ui/list";
import { useColors } from "@/ui/theme";
import { addAuctionPlayers } from "~/app/tournaments/auction-actions";
import type { FoundPlayer } from "~/lib/player-search";
import type { LiveAuction } from "../use-live-auction";
import { AT_ONCE } from "./players-words";

/** What the page of players and its sheets share. */

/** One thing at a time, by a name of its own: the auctioneer's page lies under this one, is of the same tournament, and sends too. */
export const useSendPlayers = (id: string) => useSend(`${id} players`);

/** Whose tournament it is: its members are found first. */
export interface Club { id: string; name: string }

/** A step as the sheet shows it. */
export interface Shown {
  title: string;
  note?: string;
  body: ReactNode;
  footer?: ReactNode;
  /** To the step before this one. */
  back?: () => void;
}

export interface Skipped { id: string; name: string; reason: string }

/** What each way to put players in is given. */
export interface AddOf extends ReturnType<typeof useSend> {
  now: LiveAuction;
  club: Club | null | undefined;
  /** Who is in the auction, as whoever is found is. */
  people: FoundPlayer[];
  /** Told who went in, and who was left out and why. */
  went: (names: string[], skipped?: Skipped[]) => void;
}

/** Somebody new is asked for with one id until there is an answer, also from a sheet that was closed and opened again. */
export const requests = requestIds();

interface Known { id: string; name: string }

/** Players who are on OpenScorer, as many at a time as the server takes. Who is in stays in when a later part fails. */
export async function addKnown(id: string, players: readonly Known[], went: (players: Known[], skipped: Skipped[]) => void): Promise<{ error: string | null }> {
  for (let at = 0; at < players.length; at += AT_ONCE.known) {
    const part = players.slice(at, at + AT_ONCE.known);
    const { data, error } = await addAuctionPlayers(id, part.map((p) => p.id));
    if (!data) return { error };
    const why = new Map(data.skipped.map((s) => [s.id, s]));
    // By the name they were chosen by: the server has none for one whose page is gone.
    went(part.filter((p) => !why.has(p.id)), part.flatMap((p) => (why.has(p.id) ? [{ ...why.get(p.id)!, name: p.name }] : [])));
  }
  return { error: null };
}

/** At the end of a row that a tap puts in or leaves out. */
export function Tick({ on }: { on: boolean }) {
  const colors = useColors();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 2, borderColor: colors.input, backgroundColor: on ? colors.primary : undefined }}>
      {on ? <Check size={16} color={colors.onPrimary} /> : null}
    </View>
  );
}

/** As many as one looks through. */
const SHOWN = 60;

/** A long list in a sheet, which draws all there is: the first of them, and the others after a tap. */
export function Rows<P>({ of, row }: { of: readonly P[]; row: (player: P) => ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? of : of.slice(0, SHOWN);
  return (
    <>
      <List>{shown.map(row)}</List>
      {shown.length < of.length ? <Button wide look="soft" label={`Show ${of.length - shown.length} more`} onPress={() => setAll(true)} /> : null}
    </>
  );
}
