import * as QuickActions from "expo-quick-actions";
import { router, usePathname, type Href } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { Platform, Settings } from "react-native";
import { closeMatchSheet } from "@/matches/match-sheet-store";
import { useAuth } from "~/lib/auth";
import { shortcutsFor, type Shortcut } from "./choose";
import { useScoringNow, watchScoring } from "./scoring-now";

/** Android's are drawn by `plugins/with-shortcuts.js`; an iPhone has its own. */
const ICON: Record<Shortcut["id"], string> = Platform.OS === "ios"
  ? { score: "symbol:figure.cricket", start: "symbol:plus", live: "symbol:dot.radiowaves.left.and.right", mine: "symbol:person" }
  : { score: "shortcut_score", start: "shortcut_start", live: "shortcut_live", mine: "shortcut_mine" };

const pathOf = (action?: QuickActions.Action | null) => (typeof action?.params?.href === "string" ? action.params.href : null);

let taken = false;
/** The shortcut that started the app, once. On an iPhone our own plugin keeps it (`with-shortcuts.js`). */
function first(): string | null {
  if (taken) return null;
  taken = true;
  const kept: unknown = Platform.OS === "ios" ? Settings.get("openscorer.shortcut") : null;
  return pathOf(QuickActions.initial) ?? (typeof kept === "string" ? kept : null);
}

/** The shortcuts on the app's icon: what they are now, and where they go. */
export function Shortcuts() {
  const { user, loading } = useAuth();
  const scoring = useScoringNow();
  const here = usePathname();
  const wanted = JSON.stringify(shortcutsFor(user?.id, scoring));
  useEffect(() => {
    // Until we know who it is, those of last time stay.
    if (loading) return;
    const items = (JSON.parse(wanted) as Shortcut[]).map(({ id, title, path }) => ({ id, title, icon: ICON[id], params: { href: path } }));
    void QuickActions.setItems(items).catch(() => undefined);
  }, [wanted, loading]);
  useEffect(watchScoring, []);

  const open = useEffectEvent((path: string | null) => {
    if (!path) return;
    closeMatchSheet();
    // A list is a tab: back down to it, not a second set of tabs on top.
    // `at`: asked for again, it shows the same list again.
    if (path.startsWith("/matches?")) router.dismissTo(`${path}&at=${Date.now()}` as Href);
    else if (path !== here) router.push(path as Href);
  });
  useEffect(() => {
    // The pages are not there yet in this very moment.
    const soon = setTimeout(() => open(first()));
    const sub = QuickActions.addListener((action) => open(pathOf(action)));
    return () => {
      clearTimeout(soon);
      sub.remove();
    };
  }, []);
  return null;
}
