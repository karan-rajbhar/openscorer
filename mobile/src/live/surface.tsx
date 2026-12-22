import type { LiveScore } from "./score";

/** Where there is no lock screen of ours (`.android`, `.ios` have theirs). */
export const mayShow = async (): Promise<boolean> => false;
export const askToShow = async (): Promise<boolean> => false;
export const show = async (_score: LiveScore, _url: string): Promise<void> => undefined;
export const clear = async (): Promise<void> => undefined;
