import { useId, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import type { CommandRecord, useOverlayProducer } from "~/components/overlay/use-overlay-producer";
import type { DeskKind } from "~/lib/overlay/desk";
import { cn } from "~/lib/utils";

/** The look of the control room: dark, whatever the site is, as it stands beside the stream's picture. */

type Producer = ReturnType<typeof useOverlayProducer>;
export type Send = Producer["send"];
export type Choose = Producer["choose"];

export const BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40";
export const QUIET = `${BUTTON} border-white/10 bg-white/5 text-slate-100 hover:bg-white/10`;
export const ON_AIR = `${BUTTON} border-red-500/60 bg-red-500/15 text-white`;
export const SELECTED = `${BUTTON} border-white/70 bg-white/15 text-white`;
export const PRIMARY = `${BUTTON} border-white bg-white text-black hover:bg-white/90`;
export const TYPED =
  "min-h-11 w-full rounded-lg border border-white/10 bg-black/40 px-3 text-base text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-hidden sm:text-sm";
export const PICKED =
  "min-h-11 rounded-lg border border-white/10 bg-slate-900 px-2 text-sm text-white";

/** Where on the picture something goes: all over it, a line at its foot, or a moment that plays. The words stand beside it. */
export function KindDrawing({ kind }: { kind: DeskKind }) {
  return (
    <svg viewBox="0 0 18 12" aria-hidden="true" className="h-3 w-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="0.75" y="0.75" width="16.5" height="10.5" rx="2" fill={kind === "full" ? "currentColor" : "none"} />
      {kind === "line" && <path d="M3.5 8.5h11" strokeWidth="2" />}
      {kind === "moment" && <path d="M7 3.5v5l4.5-2.5z" fill="currentColor" stroke="none" />}
    </svg>
  );
}

export function Panel({
  title,
  hint,
  children,
  className,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("rounded-xl border border-white/10 bg-[#0e131d] p-4", className)}
    >
      <div className="mb-3 space-y-1">
        <h2 id={id} className="text-base font-semibold text-white">
          {title}
        </h2>
        {hint && <p className="text-sm text-slate-400">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** The latest command's fate, read out to screen readers too. */
export function CommandStatusLine({
  last,
  listening,
  onRetry,
}: {
  last: CommandRecord | null;
  listening: boolean;
  onRetry: () => void;
}) {
  let body: ReactNode = (
    <span className="text-slate-400">
      Nothing sent yet. What you send shows above once the stream has it.
    </span>
  );
  if (last?.status === "sending") {
    body = (
      <span className="flex items-center gap-2 text-slate-200">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        Sending: {last.label}
      </span>
    );
  } else if (last?.status === "sent") {
    body = (
      <span className="flex items-center gap-2 text-slate-200">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        Sent: {last.label}.{" "}
        {listening
          ? "Waiting for the overlay to confirm."
          : "This page has lost its connection, so it cannot confirm."}
      </span>
    );
  } else if (last?.status === "on_air") {
    body = (
      <span className="flex items-center gap-2 text-emerald-300">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        On air: {last.label}
      </span>
    );
  } else if (last?.status === "failed") {
    body = (
      <span className="flex flex-wrap items-center gap-2 text-red-300">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        Not sent: {last.label}. {last.message}
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-red-400/40 px-2 py-1 text-sm text-white hover:bg-red-500/20"
        >
          Try again
        </button>
      </span>
    );
  }
  return (
    <div
      role="status"
      aria-label="Last command"
      aria-live="polite"
      className="rounded-lg bg-black/40 px-3 py-2 text-sm"
    >
      {body}
    </div>
  );
}
