import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Gavel, Trophy } from "lucide-react-native";
import { SLOW } from "@/data/list-query";
import { tournamentKey, type TournamentPage } from "@/data/tournament";
import { openSitePage } from "@/links/site-page";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { useColors } from "@/ui/theme";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { auctionOf } from "~/lib/auction/parse";
import { AUCTIONS } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { getFirebaseDb } from "~/lib/firebase/client";
import { readDoc } from "~/lib/firebase/realtime";
import { entryPlace, entryRows } from "./entry-words";
import { partUrl, type SitePart } from "./links";
import type { LiveAuction } from "./use-live-auction";

/** What the rows below read. Pulling the page down reads it again. */
export const entryKey = (id: string) => ["app", "auction", id];

/** The way to the auction. Most tournaments hold none, and have no row. */
export function AuctionEntry({ d, viewer, at }: { d: TournamentPage; viewer: TournamentViewer; at: "overview" | "teams" }) {
  const colors = useColors();
  const { user } = useAuth();
  const { id, auction_status: state } = d.tournament;
  const here = entryPlace(d) === at;
  // Who owns a team in it stands nowhere else. Once over, that changes nothing here.
  const { data: auction } = useQuery({
    queryKey: [...entryKey(id), state],
    queryFn: async () => auctionOf({ ...(await readDoc(getFirebaseDb(), AUCTIONS, id)), id }),
    enabled: Boolean(user) && here && state !== "finished",
    ...SLOW,
  });
  const rows = here ? entryRows(d, { organiser: viewer.organiser, auction, userId: user?.id }) : [];
  return rows.length > 0 ? (
    <List>
      {rows.map(({ title, note, to }) => (
        <Row key={to} testID={to.endsWith("/run") ? "auction-run" : "auction-board"} title={title} note={note} lead={<Gavel size={22} color={colors.onSoft} />} onPress={() => go(to)} />
      ))}
    </List>
  ) : null;
}

/** At the foot of both pages: back from a link in a chat leads Home. */
export const ToTournament = ({ now }: { now: LiveAuction }) => (
  <List><Row icon={Trophy} title={now.auction.name} note="The tournament" onPress={() => toTournament(now.id)} /></List>
);

/** Back to its page where it lies below, else in this one's place. */
export const toTournament = (id: string) => router.dismissTo(`/tournaments/${id}`);

/**
 * Opens a part of the auction on the website, signed in as here, and reads the
 * tournament again as soon as they are back: that is what it gives. `left`:
 * the browser is up, or on an iPhone closed again, so a sheet under it may close.
 */
export function useAuctionSite(id: string) {
  const { user } = useAuth();
  const queries = useQueryClient();
  return async (part?: SitePart, left?: () => void): Promise<TournamentPage | null | undefined> => {
    const { back } = await openSitePage(partUrl(id, part, user?.email));
    left?.();
    await back;
    await queries.invalidateQueries({ queryKey: tournamentKey(id) });
    return queries.getQueryData<TournamentPage | null>(tournamentKey(id));
  };
}
