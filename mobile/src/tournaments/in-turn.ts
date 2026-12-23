let last: Promise<unknown> = Promise.resolve();

/**
 * Taps on one team after the other, each answered at once, are sent in turn:
 * for each the server works the whole points table out again. Once one gets
 * no answer, those behind it are not sent. No phone code: tested in
 * `src/lib/app-tournaments`.
 */
export function inTurn<A>(action: () => Promise<A>): Promise<A> {
  const own = last.then(action);
  last = own;
  own.catch(() => {
    if (last === own) last = Promise.resolve();
  });
  return own;
}
