/**
 * How the phone apps call the server's actions (`POST /api/app/{area}/{name}`,
 * see `src/app/api/app`): a JSON list of arguments. What JSON has no word for
 * is wrapped in an object with one `$` key. Used by both ends.
 */

/** A form, as the actions behind a web form take it. */
interface FormOnWire {
  $form: [string, string][];
}
const UNDEFINED = { $undefined: true } as const;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const onlyKey = (v: Record<string, unknown>, key: string): boolean =>
  Object.keys(v).length === 1 && Object.keys(v)[0] === key;

/** Arguments as they are sent (React Native has a FormData of its own). */
export function toWire(args: readonly unknown[]): unknown[] {
  return args.map((arg) => {
    if (arg === undefined) return UNDEFINED;
    if (typeof FormData !== "undefined" && arg instanceof FormData) {
      const $form: [string, string][] = [];
      for (const [name, value] of formEntries(arg)) {
        if (typeof value === "string") $form.push([name, value]);
      }
      return { $form } satisfies FormOnWire;
    }
    return arg;
  });
}

function formEntries(form: FormData): Iterable<[string, unknown]> {
  if (typeof form.entries === "function") return form.entries();
  // React Native before its FormData could be read back like the web's.
  const parts = (form as unknown as { _parts?: [string, unknown][] })._parts;
  return parts ?? [];
}

/** The arguments as the action takes them; null when they are not a list. */
export function fromWire(sent: unknown): unknown[] | null {
  if (!Array.isArray(sent)) return null;
  const args: unknown[] = [];
  for (const arg of sent as unknown[]) {
    if (!isObject(arg)) {
      args.push(arg);
    } else if (onlyKey(arg, "$undefined")) {
      args.push(undefined);
    } else if (onlyKey(arg, "$form")) {
      const form = new FormData();
      if (!Array.isArray(arg.$form)) return null;
      for (const entry of arg.$form as unknown[]) {
        if (
          !Array.isArray(entry) ||
          typeof entry[0] !== "string" ||
          typeof entry[1] !== "string"
        ) {
          return null;
        }
        form.append(entry[0], entry[1]);
      }
      args.push(form);
    } else {
      args.push(arg);
    }
  }
  return args;
}
