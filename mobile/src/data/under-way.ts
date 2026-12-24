import { create } from "zustand";

/**
 * What each page is sending, by its name. Kept here and not in the sheet that
 * sends it: one that is closed and opened again still shows it. No phone
 * code: tested in `src/lib/app-sending`.
 */
export const useUnderWay = create<Record<string, string | undefined>>(() => ({}));

/** Once that page sends nothing any more: for a message's button, which is gone with the tap. */
export const afterThat = (page: string): Promise<void> =>
  new Promise((go) => {
    if (!useUnderWay.getState()[page]) return go();
    const stop = useUnderWay.subscribe((all) => {
      if (all[page]) return;
      stop();
      go();
    });
  });

/** Does `work`, unless that page is sending something already: then nothing. */
export async function once<T>(page: string, what: string, work: () => Promise<T>): Promise<T | undefined> {
  // Not told from what is drawn: a second tap can come before that.
  if (useUnderWay.getState()[page]) return undefined;
  useUnderWay.setState({ [page]: what });
  try {
    return await work();
  } finally {
    useUnderWay.setState({ [page]: undefined });
  }
}
