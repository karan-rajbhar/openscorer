import { AppState } from "react-native";

/** The next time they come back to the app. */
export const nextInFront = () =>
  new Promise<void>((there) => {
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      app.remove();
      there();
    });
  });

/** At once, unless another app is in front: over that one nothing opens, and a message would be gone before it is read. */
export const inFront = () => (AppState.currentState === "active" ? Promise.resolve() : nextInFront());
