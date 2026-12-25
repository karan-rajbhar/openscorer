import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Mail, MailX, Send } from "lucide-react-native";
import { useState } from "react";
import { Share, View } from "react-native";
import { useOnline } from "@/bridge/use-online";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { List, Row, SectionTitle } from "@/ui/list";
import { CouldNotLoad } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { getInvitedScorers, getInvitedStreamers, takeScorerInviteBack, takeStreamerInviteBack } from "~/app/invitations/actions";
import { getInvitedTournamentScorers, takeTournamentScorerInviteBack } from "~/app/tournaments/scorers";
import { cardDate } from "~/lib/dates";
import { inviteMessage, streamerInviteMessage, tournamentScorerMessage, type InviteMatch } from "~/lib/invite-message";

/** Who was asked to score a match and has not signed in yet. `from`: who the message says it is from. */
export const InvitedScorers = ({ match, from, offline }: { match: InviteMatch; from?: string; offline: boolean }) => (
  // Under the scorers' own: read again with them.
  <NotHereYet queryKey={["app", "matchScorers", match.id, "invited"]} load={() => getInvitedScorers(match.id)} takeBack={(id) => takeScorerInviteBack(id, match.id)} message={(email) => inviteMessage(from, email, match)} offline={offline} />
);

/** Who was asked to run the graphics of its stream. */
export const InvitedStreamers = ({ matchId, from }: { matchId: string; from?: string }) => (
  <NotHereYet queryKey={["app", "streamers", matchId, "invited"]} load={() => getInvitedStreamers(matchId)} takeBack={(id) => takeStreamerInviteBack(id, matchId)} message={(email) => streamerInviteMessage(from, email, matchId)} offline={!useOnline()} />
);

/** Who was asked to score every match of a tournament. */
export const InvitedTournamentScorers = ({ tournament, from }: { tournament: { id: string; name: string }; from?: string }) => (
  <NotHereYet queryKey={["app", "tournament-scorers", tournament.id, "invited"]} load={() => getInvitedTournamentScorers(tournament.id)} takeBack={(id) => takeTournamentScorerInviteBack(id, tournament.id)} message={(email) => tournamentScorerMessage(from, email, tournament)} offline={!useOnline()} />
);

interface Asked {
  queryKey: string[];
  load: () => ReturnType<typeof getInvitedScorers>;
  /** Of this one alone: what else they are invited to stays. */
  takeBack: (id: string) => ReturnType<typeof takeScorerInviteBack>;
  message: (email: string) => string;
  offline: boolean;
}

function NotHereYet({ queryKey, load, takeBack, message, offline }: Asked) {
  const colors = useColors();
  const { act, busy } = useAct();
  const [open, setOpen] = useState<string | null>(null);
  const invited = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await load();
      if (!data) throw new Error(error ?? "Not found");
      return data;
    },
    enabled: !offline,
  });
  if (!invited.data) return invited.isError ? <CouldNotLoad what="who is invited" error={invited.error} onRetry={() => void invited.refetch()} /> : null;
  if (!invited.data.length) return null;
  return (
    <>
      <SectionTitle title="Invited, not here yet" />
      <List>
        {invited.data.map(({ id, email, created_at }) => (
          <View key={id}>
            <Row testID="invited" expanded={open === id} icon={Mail} title={email} titleLines={0} note={created_at ? `Since ${cardDate(created_at)}` : null} end={open === id ? <View /> : <ChevronDown size={18} color={colors.mutedText} />} onPress={() => setOpen(open === id ? null : id)} />
            {open === id ? (
              <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 14 }}>
                <Button testID="send-again" wide size="sm" look="soft" icon={Send} label="Send the message again" onPress={() => void Share.share({ message: message(email) }).catch(() => undefined)} />
                <Button testID="take-back" wide size="sm" look="outline" icon={MailX} label="Take the invitation back" busy={busy} disabled={offline} onPress={() => void act(() => takeBack(id), "The invitation is taken back")} />
              </View>
            ) : null}
          </View>
        ))}
      </List>
    </>
  );
}
