import { Linking, Platform } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";

/**
 * Whether the phone has a calendar that follows an address. An iPhone's does.
 * On Android nobody's: Google's takes one only on a computer
 * (support.google.com/calendar/answer/37100), and its app opens and adds nothing.
 */
export const CALENDAR_FOLLOWS = Platform.OS === "ios";

/** The matches in the phone's calendar, kept up to date by it. */
export async function addToCalendar(of: "club" | "team" | "tournament", id: string): Promise<void> {
  try {
    await Linking.openURL(`${SITE_URL}/api/calendar/${of}/${id}.ics`.replace(/^https?:/, "webcal:"));
  } catch {
    toast.error("No calendar could be opened on this phone.");
  }
}
