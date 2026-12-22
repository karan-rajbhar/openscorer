/** A database that stops answering for a moment, for tests. */

import type { MemoryDataSource } from "../../datasource";

/** What Firestore's client throws when the database cannot be reached. */
export const unavailable = () =>
  Object.assign(new Error("14 UNAVAILABLE: No connection established"), {
    code: 14,
  });

type Method = (table: string, ...rest: unknown[]) => Promise<unknown>;

function failing(
  ds: MemoryDataSource,
  methods: readonly (keyof MemoryDataSource)[],
  table: string,
  times: number,
) {
  const state = { left: times, failed: 0 };
  const target = ds as unknown as Record<string, Method>;
  for (const name of methods) {
    const real = target[name]!.bind(ds);
    target[name] = async (t, ...rest) => {
      if (t === table && state.left > 0) {
        state.left -= 1;
        state.failed += 1;
        throw unavailable();
      }
      return real(t, ...rest);
    };
  }
  return state;
}

/** The next `times` reads of `table` fail; set `left` to 0 to recover. */
export const failReads = (ds: MemoryDataSource, table: string, times = 1) =>
  failing(ds, ["getById", "getByIds", "query"], table, times);

/** The next `times` writes to `table` fail. */
export const failWrites = (ds: MemoryDataSource, table: string, times = 1) =>
  failing(ds, ["insert", "update", "delete"], table, times);
