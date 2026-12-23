import { useEffect, useRef } from "react";

/**
 * "Who bowls?" and "Who comes in?" are asked because nobody is there: once
 * another phone has put somebody there, the question goes by itself. One
 * opened to change who is there stays, and so does one that is answered on
 * this phone (`busy`): it closes with that answer, or shows it was refused.
 */
export function useAnsweredElsewhere({ open, there, busy, close }: {
  open: boolean;
  there: boolean;
  busy: boolean;
  close: () => void;
}): void {
  const asks = useRef(false);
  useEffect(() => {
    if (asks.current && open && there && !busy) close();
    asks.current = open && !there && !busy;
  });
}
