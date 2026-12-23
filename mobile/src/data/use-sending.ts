import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { once, useUnderWay } from "./under-way";

/**
 * Sends one thing at a time for this page, or for `of`: a part of it, or a
 * page without an id. `there` says whether what sent it is still on screen: a
 * sheet can be closed long before a late answer comes.
 */
export function useSending(of?: string) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const page = of ?? id ?? "";
  const busy = useUnderWay((all) => all[page]) ?? null;
  const there = useRef(false);
  useEffect(() => {
    there.current = true;
    return () => { there.current = false; };
  }, []);
  return { busy, there, once: <T>(what: string, work: () => Promise<T>) => once(page, what, work) };
}
