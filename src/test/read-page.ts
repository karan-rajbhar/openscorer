import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

/** What the server sends of a page: its async parts have been read. */
export async function readPage(node: unknown): Promise<unknown> {
  if (Array.isArray(node)) return Promise.all(node.map(readPage));
  if (!isValidElement(node)) return node;
  const { type, props } = node as ReactElement<Record<string, unknown>>;
  if (typeof type === "function" && type.constructor.name === "AsyncFunction") {
    return readPage(await (type as (p: unknown) => Promise<unknown>)(props));
  }
  const changed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (isValidElement(value) || Array.isArray(value)) changed[name] = await readPage(value);
  }
  const { children = props.children, ...rest } = changed;
  return Array.isArray(children)
    ? cloneElement(node, rest, ...(children as ReactNode[]))
    : cloneElement(node, rest, children as ReactNode);
}
