import { Stack } from "expo-router";
import { Button } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { notThese, offered, useKept } from "./kept";
import { MyClaimCard } from "./my-claim";
import { Candidates, noneOf } from "./thats-me";

/**
 * Right after somebody's first sign-in: players who are called like them. One
 * tap passes it by, for who is on the way to score. Left without an answer, it
 * waits on Home.
 */
export function FirstTime({ uid, onLeave }: { uid: string; onLeave: () => void }) {
  const kept = useKept(uid);
  const players = offered(kept);
  const none = () => {
    notThese(uid, players);
    onLeave();
  };
  return (
    <>
      <Stack.Screen options={{ title: "Welcome" }} />
      <Screen contentContainerStyle={{ paddingBottom: 16 }}>
        <T v="title" accessibilityRole="header">Have you played before?</T>
        {kept.mine.map((c) => <MyClaimCard key={c.id} claim={c} way={false} />)}
        {players.length ? <><T c="muted">Somebody may have added you by name.</T><Candidates players={players} /></> : null}
      </Screen>
      <Dock>
        {kept.mine.length ? <Button testID="go-on" wide label="Go on" onPress={onLeave} /> : <Button testID="none-of-these" wide look="outline" label={noneOf(players)} onPress={none} />}
      </Dock>
    </>
  );
}
