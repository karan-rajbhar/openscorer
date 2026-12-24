import { createContext } from "react";

/** The way to the top of the page or the sheet this is in: what a finger opens there (`Swipe`) is read from its top. */
export const ToTop = createContext<() => void>(() => undefined);
