import type { Doc, MemoryDataSource, NativeFilter } from "~/lib/firebase/datasource";

/**
 * Just enough of an Admin Firestore over a memory data source for the
 * transactions `runScoringTransaction` runs, serializable like Firestore's
 * (one transaction at a time), which the memory data source alone is not.
 */
export function serializableFirestore(ds: MemoryDataSource) {
  type Ref = { table: string; id: string };
  type Query = { table: string; filters: NativeFilter[]; where: unknown };
  const query = (table: string, filters: NativeFilter[]): Query => ({
    table,
    filters,
    where: (field: string, op: NativeFilter["op"], value: unknown) =>
      query(table, [...filters, { field, op, value }]),
  });
  const snap = (doc: Doc | null, id: string) => ({
    exists: !!doc,
    id,
    data: () => (doc ? { ...doc, id: undefined } : undefined),
  });
  let queue: Promise<unknown> = Promise.resolve();
  return {
    collection: (table: string) => ({
      doc: (id: string): Ref => ({ table, id }),
      ...query(table, []),
    }),
    runTransaction<R>(fn: (tx: unknown) => Promise<R>): Promise<R> {
      const run = queue.then(async () => {
        const writes: (() => Promise<void>)[] = [];
        const tx = {
          get: async (target: Ref | Query) =>
            "id" in target
              ? snap(await ds.getById(target.table, target.id), target.id)
              : {
                  docs: (await ds.query(target.table, target.filters)).map(
                    (d) => snap(d, d.id),
                  ),
                },
          getAll: async (...refs: Ref[]) =>
            Promise.all(refs.map(async (r) => snap(await ds.getById(r.table, r.id), r.id))),
          // With options (`merge`, `mergeFields`) what is not named stays.
          set: (ref: Ref, data: Doc, opts?: object) =>
            writes.push(async () => {
              const before = opts ? await ds.getById(ref.table, ref.id) : null;
              await ds.insert(ref.table, [{ ...before, ...data, id: ref.id }]);
            }),
          delete: (ref: Ref) => writes.push(() => ds.delete(ref.table, ref.id)),
        };
        const result = await fn(tx);
        for (const write of writes) await write();
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}
