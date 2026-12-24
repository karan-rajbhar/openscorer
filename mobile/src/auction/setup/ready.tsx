import { CircleAlert, CircleCheck } from "lucide-react-native";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Dock } from "@/ui/dock";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors } from "@/ui/theme";
import { ToTournament } from "../entry";
import { partPath } from "../links";
import type { LiveAuction } from "../use-live-auction";
import { useChanges } from "./changes";
import { PartRows } from "./part-rows";
import { fewOf, FIRST_TIME, NEXT, readyOf } from "./ready-words";
import { useTournamentTeams } from "./tournament-teams";

/** Before the start: what there is and what is missing, and in reach of the thumb the one key that is always the next step. */
export function Ready({ now: heard, onStart }: { now: LiveAuction; onStart: () => void }) {
  const colors = useColors();
  const { auction, pool, busy, saveRules } = useChanges(heard);
  const now = { ...heard, auction, pool };
  const { leftOut } = useTournamentTeams(now);
  const { rows, next } = readyOf(auction, pool);
  const few = fewOf(auction, pool);
  // What the key says is open at once there: the same words a second time would look as if nothing had happened.
  const add = () => go(`${partPath(now.id, "players")}?add=1`);
  const step = { teams: () => go(`${partPath(now.id, "teams")}?choose=1`), players: add, start: onStart };
  const ask = (least: number) => void saveRules({ min_squad: least }, { done: () => void toast.success(`A squad needs at least ${least} now`) });
  return (
    <>
      <Screen contentContainerStyle={{ paddingBottom: 16 }}>
        <SectionTitle title="Get it ready" />
        {pool?.players.length === 0 ? <T c="muted">{FIRST_TIME}</T> : null}
        {pool ? (
          <List>
            {rows.map(({ key, label, detail, done, short }) => {
              const fine = done && !short;
              const Mark = fine ? CircleCheck : CircleAlert;
              return (
                <Row
                  key={key} testID={`step-${key}`} title={label} note={[detail, key === "teams" && leftOut].filter(Boolean).join("\n")} noteLines={0}
                  lead={<Mark size={22} color={fine ? colors.brand : colors.warning} />} onPress={() => go(partPath(now.id, key))}
                />
              );
            })}
          </List>
        ) : <Bone height={208} round={radius.lg} />}
        {few ? (
          <Card style={{ padding: 16, gap: 10 }}>
            <View>
              <T v="strong">{few.said}</T>
              <T v="small" c="muted">{few.rule}</T>
            </View>
            {few.offer ? <Button testID="ask-fewer" wide look="soft" label={`Ask for at least ${few.offer}`} busy={busy === "rules"} disabled={busy !== null} onPress={() => ask(few.offer!)} /> : null}
            <Button testID="more-players" wide look="outline" label="Add more players" onPress={add} />
          </Card>
        ) : null}
        <SectionTitle title="If you like" />
        <PartRows now={now} parts={["categories", "registration"]} />
        <ToTournament now={now} />
      </Screen>
      <Dock>
        {/* The players are not read yet: 60 may be in. */}
        {next ? <Button testID={next === "start" ? "start" : `next-${next}`} wide label={NEXT[next]} onPress={step[next]} /> : <Bone height={TOUCH + 2} round={radius.full} />}
      </Dock>
    </>
  );
}
