import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Mail, MailX, Send } from "lucide-react-native";
import { useState } from "react";
import { Share, View } from "react-native";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { List, Row, SectionTitle } from "@/ui/list";
import { CouldNotLoad } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { getInvitedScorers, takeScorerInviteBack } from "~/app/invitations/actions";
import { cardDate } from "~/lib/dates";
import { inviteMessage, type InviteMatch } from "~/lib/invite-message";

/** Who was asked to score a match and has not signed in yet. `from`: who the message says it is from. */
export function InvitedScorers({ match, from, offline }: { match: InviteMatch; from?: string; offline: boolean }) {
  const colors = useColors();
  const { act, busy } = useAct();
  const [open, setOpen] = useState<string | null>(null);
  const invited = useQuery({
    // Under the scorers' own: read again with them.
    queryKey: ["app", "matchScorers", match.id, "invited"],
    queryFn: async () => {
      const { data, error } = await getInvitedScorers(match.id);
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
                <Button testID="send-again" wide size="sm" look="soft" icon={Send} label="Send the message again" onPress={() => void Share.share({ message: inviteMessage(from, email, match) }).catch(() => undefined)} />
                <Button testID="take-back" wide size="sm" look="outline" icon={MailX} label="Take the invitation back" busy={busy} disabled={offline} onPress={() => void act(() => takeScorerInviteBack(id, match.id), "The invitation is taken back")} />
              </View>
            ) : null}
          </View>
        ))}
      </List>
    </>
  );
}
