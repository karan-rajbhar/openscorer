import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MemoryDataSource, type NativeFilter, type NativeOrder } from "~/lib/firebase/datasource";

interface Index {
  collectionGroup: string;
  fields: { fieldPath: string; order?: "ASCENDING" | "DESCENDING"; arrayConfig?: "CONTAINS" }[];
}

const EQUAL = new Set(["==", "in", "array-contains"]);
const INDEXES = (JSON.parse(readFileSync(join(process.cwd(), "firestore.indexes.json"), "utf8")) as { indexes: Index[] }).indexes;

/**
 * What Firestore would ask an index for, and does not find; null when the
 * question can be answered. Fields that must equal something may come from
 * several indexes, each with what the list is ordered by at its end.
 */
export function missingIndex(table: string, filters: NativeFilter[], order: NativeOrder[] = [], summed?: string, indexes = INDEXES): string | null {
  const same = [...new Set(filters.filter((f) => EQUAL.has(f.op)).map((f) => f.field))];
  const range = filters.find((f) => !EQUAL.has(f.op))?.field;
  const asked: { field: string; direction?: string }[] = order.length ? order : range ? [{ field: range }] : [];
  const tail = [...asked, ...(summed ? [{ field: summed, direction: undefined }] : [])].filter((o) => !same.includes(o.field));
  if (!tail.length || (tail.length === 1 && !same.length)) return null;
  const covered = new Set<string>();
  let found = false;
  for (const { collectionGroup, fields } of indexes) {
    const first = fields.slice(0, -tail.length).map((f) => f.fieldPath);
    const last = fields.slice(-tail.length);
    const serves =
      collectionGroup === table &&
      fields.length >= tail.length &&
      first.every((f) => same.includes(f)) &&
      tail.every((o, i) => last[i]?.fieldPath === o.field && (!o.direction || last[i]?.order === (o.direction === "desc" ? "DESCENDING" : "ASCENDING")));
    if (!serves) continue;
    found = true;
    for (const f of first) covered.add(f);
  }
  if (found && same.every((f) => covered.has(f))) return null;
  return `${table}: ${[...same, ...tail.map((o) => `${o.field} ${o.direction ?? "asc"}`)].join(", ")}`;
}

let refusing = true;
/** For a test of made-up questions: how they are asked, not whether Firestore answers. */
export const askWithoutIndexes = () => {
  refusing = false;
};

/**
 * Neither the emulator nor MemoryDataSource refuses a question without an
 * index; Firestore does, and only in production. So the tests' one does too.
 */
export function refuseWithoutIndex() {
  const refuse = (missing: string | null) => {
    if (missing && refusing) throw new Error(`The query requires an index (firestore.indexes.json): ${missing}`);
  };
  const { query, count, sum } = MemoryDataSource.prototype;
  MemoryDataSource.prototype.query = async function (table, filters, options) {
    refuse(missingIndex(table, filters, options?.orderBy));
    return query.call(this, table, filters, options);
  };
  MemoryDataSource.prototype.count = async function (table, filters) {
    refuse(missingIndex(table, filters));
    return count.call(this, table, filters);
  };
  MemoryDataSource.prototype.sum = async function (table, filters, field) {
    refuse(missingIndex(table, filters, [], field));
    return sum.call(this, table, filters, field);
  };
}
