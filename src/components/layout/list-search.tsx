import { LiveSearch } from "~/components/layout/live-search";

/**
 * The search box of a list page. The whole app's search is `/search`; this
 * one narrows the list on screen, as you type (`LiveSearch`).
 */
export function ListSearch(props: {
  action: string;
  name?: string;
  value?: string;
  label: string;
  placeholder: string;
  /** Kept in the URL when searching (`view=all`). */
  hidden?: Record<string, string>;
}) {
  return <LiveSearch {...props} className="sm:max-w-sm" />;
}
