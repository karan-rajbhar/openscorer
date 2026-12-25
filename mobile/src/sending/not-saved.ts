import * as Notifications from "expo-notifications";

const ID = "not-saved";

/** One quiet notification, and only where they are allowed: never asks. */
export async function tellNotSaved(): Promise<void> {
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.setNotificationChannelAsync(ID, {
    name: "Balls that were not saved",
    importance: Notifications.AndroidImportance.LOW,
    showBadge: false,
  });
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: { title: "Some balls were not saved", body: "Open the match in OpenScorer to see which.", sound: false },
    trigger: { channelId: ID },
  });
}
