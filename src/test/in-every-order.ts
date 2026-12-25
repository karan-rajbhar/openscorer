import { setImmediate } from "node:timers/promises";
import { MemoryDataSource, type DataSource, type Doc } from "~/lib/firebase/datasource";
import { serializableFirestore } from "./serializable-firestore";

type Act = (ds: DataSource) => Promise<unknown>;

/**
 * Two people at one moment: `a` and `b` take their steps (a read, a write, a
 * whole transaction) in every order there is, each time on a store of their
 * own, and `holds` looks at it afterwards. `said`: what each was answered, or
 * the error. Answers how many orders there were.
 */
export async function inEveryOrder(
  seed: () => Record<string, Doc[]>,
  a: Act,
  b: Act,
  holds: (ds: MemoryDataSource, said: unknown[]) => Promise<void>,
): Promise<number> {
  const toTry: number[][] = [[]];
  let orders = 0;
  for (; toTry.length > 0; orders += 1) {
    const given = toTry.pop()!;
    const store = new MemoryDataSource(seed());
    const firestore = serializableFirestore(store);
    const waiting: [(() => void)[], (() => void)[]] = [[], []];
    const as = (who: 0 | 1): DataSource => {
      let within = false;
      const turn = async () => {
        if (!within) await new Promise<void>((go) => waiting[who].push(go));
      };
      const own = {
        ...firestore,
        runTransaction: async (work: (tx: unknown) => Promise<unknown>) => {
          await turn();
          within = true;
          return firestore.runTransaction(work).finally(() => {
            within = false;
          });
        },
      };
      return new Proxy(store, {
        get(_, key) {
          if (key === "firestore") return own;
          const it: unknown = Reflect.get(store, key);
          if (typeof it !== "function") return it;
          return async (...args: unknown[]) => {
            await turn();
            return it.apply(store, args) as unknown;
          };
        },
      });
    };
    const both = Promise.all([a(as(0)), b(as(1))].map((act) => act.catch((err: unknown) => err)));
    const steps: number[] = [];
    for (;;) {
      // Each goes on by itself until it asks the store again, or is done.
      await setImmediate();
      const may = ([0, 1] as const).filter((who) => waiting[who].length > 0);
      if (may.length === 0) break;
      const who = (given[steps.length] ?? may[0]) as 0 | 1;
      if (steps.length >= given.length && may.length === 2) toTry.push([...steps, 1]);
      steps.push(who);
      for (const go of waiting[who].splice(0)) go();
    }
    await holds(store, await both);
  }
  return orders;
}
