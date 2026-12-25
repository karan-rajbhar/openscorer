import { useLayoutEffect, useRef, useState } from "react";

/** How large a box has become: what is painted under its letters has to know. */
export function useMeasured<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const measure = () => setSize((now) => (now.width === box.offsetWidth && now.height === box.offsetHeight ? now : { width: box.offsetWidth, height: box.offsetHeight }));
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, []);
  return [ref, size] as const;
}
