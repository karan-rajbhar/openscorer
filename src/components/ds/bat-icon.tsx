import { cn } from "~/lib/utils";

/**
 * A cricket bat beside the two at the crease: in colour for whoever faces,
 * quiet for the other. Say "on strike" in words next to it for screen readers.
 */
export function BatIcon({ facing, className }: { facing: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("h-4 w-4 shrink-0 fill-current", facing ? "text-link" : "text-muted-foreground opacity-35", className)}
    >
      <g transform="rotate(45 12 12)">
        <rect x="10.8" y="-1.5" width="2.4" height="9" rx="1.2" />
        <rect x="8.4" y="6.5" width="7.2" height="18" rx="2.6" />
      </g>
    </svg>
  );
}
