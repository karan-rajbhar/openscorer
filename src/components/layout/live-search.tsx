"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";

/** Long enough that a word typed at a phone's pace is one search. */
const PAUSE_MS = 400;

/**
 * A search box that answers as you type: nothing on screen said that Enter
 * was needed. Still a plain GET form, so it works before the page's
 * JavaScript loads, and the search is in the URL (replaced, so Back leaves
 * the search instead of undoing it letter by letter).
 */
export function LiveSearch({
  action,
  name = "search",
  value = "",
  label,
  placeholder,
  hidden,
  minLength = 1,
  autoFocus,
  className,
  inputClassName,
}: {
  action: string;
  name?: string;
  value?: string;
  label: string;
  placeholder: string;
  /** Kept in the URL when searching (`view=all`). */
  hidden?: Record<string, string>;
  /** Fewer letters than this are not searched for. */
  minLength?: number;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const router = useRouter();
  const [searching, startSearch] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** What the page shows or has been asked for. */
  const asked = useRef(value.trim());

  // A link chosen meanwhile wins: the search must not take the page back.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a")) {
        clearTimeout(timer.current);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimeout(timer.current);
    };
  }, []);

  // The URL changed from elsewhere (a "show all" link): the box follows,
  // unless someone is typing in it.
  useEffect(() => {
    const box = input.current;
    if (!box || value.trim() === asked.current) return;
    if (document.activeElement === box) return;
    box.value = value;
    asked.current = value.trim();
  }, [value]);

  const search = () => {
    clearTimeout(timer.current);
    const typed = input.current?.value.trim() ?? "";
    // Too short to search for: what an earlier search found goes too.
    const text = typed.length < minLength ? "" : typed;
    if (text === asked.current) return;
    asked.current = text;
    const params = new URLSearchParams(hidden);
    if (text) params.set(name, text);
    const query = params.toString();
    startSearch(() => {
      router.replace(query ? `${action}?${query}` : action, { scroll: false });
    });
  };

  const Icon = searching ? Loader2 : Search;
  return (
    <form
      action={action}
      method="GET"
      role="search"
      className={cn("relative w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        search();
        // The phone's keyboard would cover the results.
        input.current?.blur();
      }}
    >
      <Icon
        className={cn(
          "pointer-events-none absolute left-3.5 top-1/2 -mt-2 h-4 w-4 text-muted-foreground",
          searching && "animate-spin",
        )}
        aria-hidden="true"
      />
      <Input
        ref={input}
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="off"
        name={name}
        type="search"
        enterKeyHint="search"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={value}
        autoFocus={autoFocus}
        onChange={() => {
          clearTimeout(timer.current);
          timer.current = setTimeout(search, PAUSE_MS);
        }}
        // The browser's own clear cross is not the app's (N14).
        className={cn(
          "h-11 w-full pl-10 [&::-webkit-search-cancel-button]:appearance-none",
          inputClassName,
        )}
      />
      {Object.entries(hidden ?? {}).map(([key, val]) => (
        <input key={key} type="hidden" name={key} value={val} />
      ))}
      <span role="status" className="sr-only">
        {searching ? "Searching" : ""}
      </span>
    </form>
  );
}
