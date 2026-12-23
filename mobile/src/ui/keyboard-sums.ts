/** What the phone's keyboard covers of a page, in points. No phone code: tested with the site. */

/**
 * How much of a page that ends at `end` is under the keyboard. Android's
 * `height` leaves out the phone's own bar below, which it covers too.
 */
export const covered = (end: number, keyboard: { window: number; bar: number; height: number }): number =>
  Math.max(0, end - (keyboard.window - keyboard.bar - keyboard.height));

/** Between a field and the keyboard under it. */
const AIR = 16;

/**
 * Where to scroll a page to, for a field to end above the keyboard; null: it
 * is in sight as it is. `y` is a place in the window, `top` one in what scrolls.
 */
export function scrollFor(field: { y: number; top: number; height: number }, page: { y: number; height: number }, room: number): number | null {
  const seen = page.height - room;
  if (field.y + field.height + AIR <= page.y + seen) return null;
  return field.top + field.height + AIR - seen;
}
