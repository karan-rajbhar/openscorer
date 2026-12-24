import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { SavesTo } from "./app-files";

interface Downloads {
  /** Puts a file of ours there, and says where it is now. A second one of its name gets a "(1)". */
  save: (file: string, name: string, type: string) => Promise<string>;
  /** Shows one with the phone's own app for it; false: there is none. */
  open: (address: string, type: string) => Promise<boolean>;
}

/** The phone's Downloads (`modules/downloads`); null where an app has no such place: on an iPhone, and before Android 10. */
export const downloads = Platform.OS === "android" && Number(Platform.Version) >= 29 ? requireOptionalNativeModule<Downloads>("Downloads") : null;

/** Where a file can be kept: there, or by an iPhone's share sheet ("Save to Files"). Android's own only sends. */
export const savesTo: SavesTo = downloads ? "downloads" : Platform.OS === "ios" ? "share sheet" : null;
