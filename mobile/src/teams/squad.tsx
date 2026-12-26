import { Ellipsis, Send, UserPlus, Users, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { SignInToAnswer, ToAnswer } from "@/claims/answer";
import { WhichOne } from "@/claims/on-pages";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import type { ClaimToAnswer } from "~/lib/claims/types";
import { groupText } from "~/lib/claims/words";
import { possibleDuplicates, type DuplicatePair } from "~/lib/player-search";
import { nameOf } from "./player-views";
import { inRoleOrder, squadWords } from "./team";
import type { ViewProps } from "./team-sheet";

type TabProps = Omit<ViewProps, "onClose">;

/** `asks`: who says to be one of them. `byGroupLink`: opened to find oneself in it. `byReminder`: to say yes to somebody. */
export function Squad({ d: { team, squad }, viewer, onView, asks, byGroupLink, byReminder }: TabProps & { asks: readonly ClaimToAnswer[]; byGroupLink: boolean; byReminder: boolean }) {
  const add = viewer.manages ? () => onView({ at: "add" }) : undefined;
  const { summary, noteOf } = squadWords(squad, viewer.claims, viewer.guests);
  return (
    <>
      {byGroupLink ? <WhichOne team={team} squad={squad} /> : null}
      {byReminder ? <SignInToAnswer /> : null}
      <ToAnswer claims={asks} onOpen={(claims) => onView({ at: "answer", claims })} />
      {!squad.length ? (
        <Empty icon={UsersRound} title="No players yet" note={add ? "Add them, then choose the captain and the wicket-keeper." : "The squad will be here."} action={add && "Add players"} onAction={add} />
      ) : (
        <>
          {/* A squad of one is the person who made the team: it is still to be filled. */}
          {add ? <Button testID="add-players" {...(squad.length > 1 ? { size: "sm", look: "soft" } : { wide: true })} icon={UserPlus} label="Add players" onPress={add} /> : null}
          {viewer.manages ? <Twice {...{ d: { team, squad }, viewer, onView }} /> : null}
          <SectionTitle title={`${squad.length} ${squad.length === 1 ? "player" : "players"}`} />
          {summary ? <List><Row testID="send-group-link" icon={Send} title="Send the link to your group" note={summary} onPress={() => void Share.share({ message: groupText(team, SITE_URL) }).catch(() => undefined)} /></List> : null}
          <List>
            {inRoleOrder(squad).map((p) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Row
                    title={nameOf(p)} lead={<Avatar name={nameOf(p)} url={p.user?.avatar_url} size={36} />}
                    note={[noteOf(p), p.jersey_number === null ? null : `No. ${p.jersey_number}`].filter(Boolean).join(" · ") || null}
                    end={<View />} onPress={() => go(`/players/${p.user_id}`)}
                  />
                </View>
                {viewer.manages ? <View style={{ paddingRight: 6 }}><IconButton icon={Ellipsis} label={`More for ${nameOf(p)}`} onPress={() => onView({ at: "player", player: p })} /></View> : null}
              </View>
            ))}
          </List>
        </>
      )}
      {team.description ? (
        <>
          <SectionTitle title="About" />
          <Card style={{ padding: 16 }}><T selectable>{team.description}</T></Card>
        </>
      ) : null}
    </>
  );
}

/** As the site keeps them: pairs said to be two people, on this phone. */
const apartKey = (teamId: string) => `cric_dup_dismissed_${teamId}`;
const pairKey = ({ duplicate, keeper }: DuplicatePair) => `${duplicate.id}:${keeper.id}`;

function readApart(teamId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(apartKey(teamId)) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** Players added by name who may be somebody else in the squad: one person's runs and wickets in two places. */
function Twice({ d: { team, squad }, viewer, onView }: TabProps) {
  const [apart, setApart] = useState(() => readApart(team.id));
  const pairs = possibleDuplicates(squad.map((p) => ({ id: p.user_id, name: nameOf(p) })), (id) => viewer.claims[id]?.state === "placeholder" && !viewer.guests?.[id]).filter((p) => !apart.includes(pairKey(p)));
  if (!pairs.length) return null;
  const keepApart = (pair: DuplicatePair) => {
    const next = [...apart, pairKey(pair)];
    setApart(next);
    try {
      localStorage.setItem(apartKey(team.id), JSON.stringify(next));
    } catch {
      // Asked again another time.
    }
  };
  return (
    <>
      <SectionTitle title="Here twice?" />
      <List>
        {pairs.map((pair) => (
          <Row
            key={pairKey(pair)} testID="twice" icon={Users} title={`${pair.duplicate.name} and ${pair.keeper.name}`} note="If they are one person, their figures belong together"
            onPress={() => onView({ at: "merge", from: pair.duplicate, to: pair.keeper, onApart: () => keepApart(pair) })}
          />
        ))}
      </List>
    </>
  );
}
