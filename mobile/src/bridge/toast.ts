/**
 * `sonner` for the site's code: `toast.success("...")` and so on, shown by
 * the app's own `<Toaster />` (`@/ui/toaster`).
 */
import { AccessibilityInfo } from "react-native";
import { create } from "zustand";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { play, playIfQuiet } from "./haptics";

export type ToastKind = "plain" | "success" | "error" | "info" | "warning" | "loading";

export interface ToastOptions {
  id?: string | number;
  description?: unknown;
  duration?: number;
  action?: { label: unknown; onClick: (event?: unknown) => void };
  [other: string]: unknown;
}

export interface Toast {
  id: string | number;
  kind: ToastKind;
  message: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  /** When it goes by itself (null: when it is dismissed). */
  until: number | null;
}

/** An error stays until it can be read twice. */
const DURATION: Record<ToastKind, number> = {
  plain: 4000, success: 2500, error: 6000, info: 4000, warning: 6000, loading: Infinity,
};

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

let last = 0;

function show(kind: ToastKind, message: unknown, options: ToastOptions = {}) {
  const id = options.id ?? `t${++last}`;
  const duration = options.duration ?? DURATION[kind];
  const text = String(message);
  const toast: Toast = {
    id,
    kind,
    message: text,
    description: options.description ? String(options.description) : undefined,
    action: options.action
      ? { label: String(options.action.label), onClick: () => options.action?.onClick() }
      : undefined,
    until: Number.isFinite(duration) ? Date.now() + duration : null,
  };
  // The same words again (a tap repeated) are one toast, not two. And once
  // something got through, the server can be reached: an answer that was lost
  // is often of what is said to be done now.
  const over = (t: Toast) => t.id === id || t.message === text || (kind === "success" && t.message === NETWORK_ERROR_MESSAGE);
  useToasts.setState(({ toasts }) => ({ toasts: [...toasts.filter((t) => !over(t)), toast].slice(-2) }));
  AccessibilityInfo.announceForAccessibility([text, toast.description].filter(Boolean).join(". "));
  if (kind === "error") play("refused");
  if (kind === "success") playIfQuiet("sent");
  return id;
}

const of = (kind: ToastKind) => (message: unknown, options?: ToastOptions) =>
  show(kind, message, options);

export const toast = Object.assign(of("plain"), {
  success: of("success"),
  error: of("error"),
  info: of("info"),
  warning: of("warning"),
  loading: of("loading"),
  message: of("plain"),
  dismiss: (id?: string | number) =>
    useToasts.setState(({ toasts }) => ({
      toasts: id === undefined ? [] : toasts.filter((t) => t.id !== id),
    })),
});
