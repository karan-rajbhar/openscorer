import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { FROM_PLAY, SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";
import { newestOf, type NewestApp } from "@/home/newer-app";
import { useKeptFresh } from "./in-front";

/** This app's own: "1.0.18". */
export const OWN_VERSION = Constants.expoConfig?.version ?? "";

const HOUR_MS = 60 * 60_000;

/**
 * The newest app there is, as the site knows it; null as long as it is not
 * known. Only an Android phone asks, and only an app that came as a file from
 * our page: nothing else would ever say that there is another.
 */
export function useNewestApp(): NewestApp | null {
  const newest = useQuery({
    queryKey: ["newest-app"],
    queryFn: async () => {
      // By its whole address: a question anybody may ask goes without who asks.
      const res = await fetch(`${SITE_URL}/api/app/version`);
      return newestOf(await res.json().catch(() => null));
    },
    enabled: Platform.OS === "android" && !FROM_PLAY && !__DEV__,
    staleTime: HOUR_MS,
    retry: false,
  });
  useKeptFresh([[newest, HOUR_MS]]);
  return newest.data ?? null;
}

/** In the phone's own browser, which keeps the file and offers to open it. */
export function getApp({ url }: NewestApp): void {
  void Linking.openURL(url).catch(() => toast.error("The new version could not be opened on this phone."));
}
