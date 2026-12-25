import { shareAsync } from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { describeError, reportClientError } from "~/lib/report-error";

/** The view a picture is made of. */
export type Drawn = RefObject<ComponentRef<typeof View> | null>;

/** What `view` shows, as a picture, `called` "the score". Should that not work, `instead` goes: the link. */
export async function sendPicture(view: Drawn, called: string, instead: () => Promise<void>): Promise<void> {
  try {
    const fileName = called.replace("the ", "").replaceAll(" ", "-");
    // Not deleted afterwards: the app it was sent to may still be reading it.
    await shareAsync(await captureRef(view, { format: "png", fileName }), { mimeType: "image/png", UTI: "public.png", dialogTitle: `Share ${called}` });
  } catch (error) {
    const { message, stack } = describeError(error);
    reportClientError({ kind: "error", message: `Share ${called}: ${message}`, stack });
    await instead();
  }
}
