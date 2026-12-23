interface DateFieldProps {
  label: string;
  /** "2026-12-23", or empty. */
  value: string;
  onChange: (day: string) => void;
  /** The first day that may be chosen. */
  from?: string;
  error?: string | null;
}

/** A day, chosen with the phone's own calendar. */
export function DateField(_: DateFieldProps) {
  return null;
}
