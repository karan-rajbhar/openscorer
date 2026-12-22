"use client";

/**
 * The scoring screen. Its state and handlers are in `screen/use-scoring-screen`
 * (over `useScoring`, which keeps the match and the phone's queue); each part
 * of the page is a file in `screen/`, and each dialog one in `components/`.
 */

import Link from "next/link";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Tabs, TabsContent } from "~/components/ui/tabs";
import { scoringViewFrom } from "./scoring-views";
import { MyPlayersContext } from "~/components/players/your-players";
import { cn } from "~/lib/utils";
import { Loader2, AlertCircle } from "lucide-react";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import { PlayerSearchContext } from "./components/PlayerPicker";
import {
  useScoringScreen,
  type LoadedScreen,
} from "./screen/use-scoring-screen";
import { ScoringStatus } from "./screen/status";
import { ScoringBar, SyncBanner } from "./screen/top-bar";
import { MatchNotices } from "./screen/match-notices";
import { Scoreboard } from "./screen/scoreboard";
import { ConsoleBanners, Console, TieActions } from "./screen/console";
import { BenchCard, BowlingAttackCard } from "./screen/side-cards";
import { MatchViews } from "./screen/match-views";
import { ScoringDialogs } from "./screen/scoring-dialogs";

export default function ScoringPage() {
  const s = useScoringScreen();
  const { authLoading, error, isAuthorized, loading, match, sunlightMode } = s;

  if (loading || authLoading || isAuthorized === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-8">
        <Card>
          <CardContent className="p-6 text-center">
            <AlertCircle className="mx-auto mb-2 h-8 w-8 text-destructive" />
            <p>{error ?? "Match not found"}</p>
            <Button asChild className="mt-4">
              <Link href="/matches">Back to matches</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const screen: LoadedScreen = { ...s, match };

  return (
    <Tabs
      // Swiping never switches: the keypad is tapped all match.
      swipeable={false}
      value={s.view}
      onValueChange={(v) => s.setView(scoringViewFrom(v))}
      data-sunlight={sunlightMode ? "true" : "false"}
      className={cn(
        // Exactly the visible height (browser bars included): the top bar
        // stays and the view scrolls under it; on phones the keypad takes
        // what is left, so Wicket / Undo stay on screen.
        "flex h-dvh w-full max-w-full flex-col overflow-x-hidden bg-background",
        sunlightMode && "sunlight-mode",
      )}
    >
      <a
        href="#main-scoring-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:shadow-lg focus:ring-2 focus:ring-ring"
      >
        Skip to scoring console
      </a>

      <ScoringBar s={screen} />

      {/* Positioned, like the views below: drawn over the wash that fades
          out under the top bar. */}
      <div className="relative shrink-0">
        <SyncBanner s={screen} />
      </div>

      {/* Positioned, so the views draw over the wash under the top bar. */}
      <main
        id="main-scoring-content"
        tabIndex={-1}
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto focus:outline-hidden"
      >
        {/* Kept mounted on the other views, so the keypad comes back as it
            was (an armed extra stays armed); hidden, and its keys off. */}
        <TabsContent
          value="score"
          forceMount
          className="mt-0 flex-1 data-[state=inactive]:hidden! max-sm:flex max-sm:flex-col"
        >
          {/* Phones: fills the height left under the top bar; it scrolls
              only when a banner (choose the bowler, the innings is over)
              needs the room, never between balls. */}
          <div className="container mx-auto grid w-full min-w-0 max-w-6xl content-start gap-2 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 max-sm:flex max-sm:flex-1 max-sm:flex-col sm:gap-6 sm:px-4 sm:py-6 lg:grid-cols-3">
            <div className="flex w-full min-w-0 flex-col gap-1 max-sm:flex-1 sm:gap-4 lg:col-span-2">
              {match.status !== "live" && (
                <div className="flex flex-wrap items-center justify-end gap-1.5 empty:hidden">
                  <ScoringStatus s={screen} />
                </div>
              )}

              <MatchNotices s={screen} />

              <Scoreboard s={screen} />

              <ConsoleBanners s={screen} />

              <Console s={screen} />

              <TieActions s={screen} />
            </div>

            <div className="hidden space-y-4 lg:block">
              <BenchCard s={screen} />

              <BowlingAttackCard s={screen} />
            </div>
          </div>
        </TabsContent>

        <MatchViews s={screen} />
      </main>

      <PlayerSearchContext.Provider value={s.findPlayers}>
        <PlayerDescribeContext.Provider value={s.describePlayer}>
          <MyPlayersContext.Provider value={s.myPlayers}>
            <ScoringDialogs s={screen} />
          </MyPlayersContext.Provider>
        </PlayerDescribeContext.Provider>
      </PlayerSearchContext.Provider>
    </Tabs>
  );
}
