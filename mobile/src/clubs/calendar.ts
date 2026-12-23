import { Linking, Platform } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";

/**
 * The matches in the phone's calendar, kept up to date by it. An iPhone's
 * takes the address itself; Android has no such calendar, but Google's does.
 */
export async function addToCalendar(of: "club" | "team", id: string): Promise<void> {
  const feed = `${SITE_URL}/api/calendar/${of}/${id}.ics`.replace(/^https?:/, "webcal:");
  try {
    await Linking.openURL(Platform.OS === "ios" ? feed : `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(feed)}`);
  } catch {
    toast.error("No calendar could be opened on this phone.");
  }
}
