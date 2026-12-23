import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { withOpened, type Item } from "./items";

/** What was opened from the search, on this phone only. */
const useStore = create<{ items: Item[] }>()(persist(() => ({ items: [] as Item[] }), { name: "openscorer-search-opened", storage: createJSONStorage(() => localStorage) }));

export const useOpenedItems = () => useStore((s) => s.items);
export const rememberOpened = (item: Item) => useStore.setState(({ items }) => ({ items: withOpened(items, item) }));
export const forgetOpened = () => useStore.setState({ items: [] });
