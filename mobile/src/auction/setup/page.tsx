import { Stack, useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { Organisers } from "../organisers";
import type { LiveAuction } from "../use-live-auction";
import { WhenThere } from "../when-there";

/** One part of an auction's set-up, before the start or while it runs: it follows the auction as the auctioneer's page does. */
export function SetupPage({ title, children }: { title: string; children: (now: LiveAuction) => ReactNode }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Organisers id={id}>{() => <WhenThere id={id}>{children}</WhenThere>}</Organisers>
    </>
  );
}
