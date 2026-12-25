import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import { setBackgroundColorAsync } from "expo-system-ui";
import { useEffect, useMemo, useState } from "react";
import { AppState, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import { followApp } from "@/bridge/app-focus";
import { CarryOn } from "@/claims/carry-on";
import { FeelPlayer } from "@/feel/player";
import { TermsSheet } from "@/legal/terms-sheet";
import { BackPreview } from "@/links/back-preview";
import { startSitePages } from "@/links/site-page";
import { startLockScreen } from "@/live/use-lock-screen";
import { MatchSheet } from "@/matches/match-sheet";
import { Shortcuts } from "@/shortcuts/shortcuts";
import { isOurFault, retryEvery } from "@/ui/load-state";
import { useSizeInBar } from "@/ui/text";
import { Toaster } from "@/ui/toaster";
import { font, useColors, useIsDark } from "@/ui/theme";
import { AuthProvider } from "~/lib/auth";
import { describeError, reportClientError } from "~/lib/report-error";

export { ErrorBoundary } from "@/ui/error-screen";

export const unstable_settings = { anchor: "(tabs)" };

/** A page whose tabs are swiped: an iPhone goes back from its edge only, not from anywhere. */
const EDGE_BACK = { fullScreenGestureEnabled: false } as const;

const ANDROID = Platform.OS === "android";

followApp((tell) => AppState.addEventListener("change", tell));

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        // A page that fails for everyone is in our error log, not only on
        // their screens.
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (!isOurFault(error)) return;
            // What was asked for, never whose: some keys hold a person's id.
            const [area, page] = query.queryKey;
            const what = area === "app" ? `app ${String(page)}` : String(area);
            const { message, stack } = describeError(error);
            reportClientError({ kind: "error", message: `${what}: ${message}`, stack });
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 2,
            gcTime: 10 * 60_000,
            // A page that could not load tries again by itself: signal at a
            // ground comes and goes, and nobody should have to notice.
            refetchInterval: (query) => retryEvery(query.state),
          },
        },
      }),
  );
  useEffect(startLockScreen, []);
  useEffect(startSitePages, []);
  const colors = useColors();
  const dark = useIsDark();
  const still = useReducedMotion();
  // An iPhone keeps it as it is; Android made it so large that "Tourna…" was left.
  const large = useSizeInBar(18);
  const title = ANDROID ? large : 18;
  // Between two pages Android shows the window, which would be its own grey.
  useEffect(() => {
    if (ANDROID) setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);
  const theme = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: colors.primary, background: colors.background, card: colors.background, text: colors.foreground, border: colors.border },
    };
  }, [colors, dark]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <ThemeProvider value={theme}>
            {/* Before the pages: the last one mounted wins, and a page may have its own. */}
            <StatusBar style="auto" />
            <NavigationBar style="auto" />
            <Stack
              screenOptions={{
                headerTitleStyle: { fontFamily: font.bold, fontSize: title },
                headerShadowVisible: false,
                // Solid: under an iPhone's glass bar every page would start behind it.
                headerTransparent: false,
                headerTintColor: colors.foreground,
                headerBackButtonDisplayMode: "minimal",
                contentStyle: { backgroundColor: colors.background },
                // From page to page as every app on the phone does. An iPhone minds less motion itself.
                ...(ANDROID && still && { animation: "none" }),
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Home" }} />
              <Stack.Screen name="sign-in" options={{ presentation: "modal", title: "Sign in", ...(ANDROID && !still && { animation: "fade_from_bottom" }) }} />
              <Stack.Screen name="search" options={{ title: "Search" }} />
              <Stack.Screen name="blocked" options={{ title: "People you blocked" }} />
              <Stack.Screen name="reports" options={{ title: "Reports" }} />
              <Stack.Screen name="matches/create" options={{ title: "New match" }} />
              <Stack.Screen name="matches/[id]/index" options={{ title: "Match", ...EDGE_BACK }} />
              <Stack.Screen name="matches/[id]/score" options={{ title: "Scoring", gestureEnabled: false }} />
              <Stack.Screen name="matches/[id]/players" options={{ title: "Replace a player", ...EDGE_BACK }} />
              <Stack.Screen name="matches/[id]/stream" options={{ title: "Stream this match" }} />
              <Stack.Screen name="matches/[id]/graphics" options={{ title: "Graphics by hand" }} />
              <Stack.Screen name="teams/index" options={{ title: "Teams" }} />
              <Stack.Screen name="teams/create" options={{ title: "New team" }} />
              <Stack.Screen name="teams/edit" options={{ title: "Edit team" }} />
              <Stack.Screen name="teams/[id]" options={{ title: "Team", ...EDGE_BACK }} />
              <Stack.Screen name="players/index" options={{ title: "Players" }} />
              <Stack.Screen name="players/[id]" options={{ title: "Player" }} />
              <Stack.Screen name="players/edit" options={{ title: "Edit profile" }} />
              <Stack.Screen name="clubs/create" options={{ title: "New club" }} />
              <Stack.Screen name="clubs/edit" options={{ title: "Edit club" }} />
              <Stack.Screen name="clubs/streams" options={{ title: "Live streams" }} />
              <Stack.Screen name="clubs/[id]" options={{ title: "Club", ...EDGE_BACK }} />
              <Stack.Screen name="tournaments/[id]/index" options={{ title: "Tournament", ...EDGE_BACK }} />
              <Stack.Screen name="tournaments/[id]/auction/index" options={{ title: "Player auction" }} />
              <Stack.Screen name="tournaments/[id]/auction/run" options={{ title: "Player auction", gestureEnabled: false }} />
              <Stack.Screen name="tournaments/[id]/auction/register" options={{ title: "Register" }} />
              <Stack.Screen name="tournaments/[id]/auction/setup" options={{ title: "Rules, teams and players" }} />
              <Stack.Screen name="tournaments/[id]/auction/rules" options={{ title: "Rules" }} />
              <Stack.Screen name="tournaments/[id]/auction/teams" options={{ title: "Teams and owners" }} />
              <Stack.Screen name="tournaments/[id]/auction/players" options={{ title: "Players", ...EDGE_BACK }} />
              <Stack.Screen name="tournaments/[id]/auction/categories" options={{ title: "Categories" }} />
              <Stack.Screen name="tournaments/[id]/auction/category" options={{ title: "Category" }} />
              <Stack.Screen name="tournaments/[id]/auction/category-players" options={{ title: "Choose players" }} />
              <Stack.Screen name="tournaments/[id]/auction/registration" options={{ title: "Names sent in" }} />
              <Stack.Screen name="tournaments/[id]/auction/trade" options={{ title: "Trade players" }} />
              <Stack.Screen name="tournaments/create" options={{ title: "New tournament" }} />
              <Stack.Screen name="tournaments/edit" options={{ title: "Edit tournament" }} />
              <Stack.Screen name="leaders/[scope]/[id]" options={{ title: "Stats", ...EDGE_BACK }} />
              <Stack.Screen name="sponsors/[scope]/[id]" options={{ title: "Sponsors" }} />
              <Stack.Screen name="join/[token]" options={{ title: "This is me" }} />
              <Stack.Screen name="join/index" options={{ title: "This is me" }} />
              <Stack.Screen name="settings" options={{ title: "Settings" }} />
              <Stack.Screen name="privacy" options={{ title: "Privacy policy" }} />
              <Stack.Screen name="terms" options={{ title: "Terms" }} />
              <Stack.Screen name="contact" options={{ title: "Contact and complaints" }} />
              <Stack.Screen name="account/delete" options={{ title: "Delete your account" }} />
              <Stack.Screen name="+not-found" options={{ title: "Not found" }} />
            </Stack>
            <MatchSheet />
            <TermsSheet />
            <Toaster />
            <FeelPlayer />
            <Shortcuts />
            <CarryOn />
            <BackPreview />
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
