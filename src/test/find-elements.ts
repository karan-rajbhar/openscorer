import { isValidElement, type ReactElement, type ReactNode } from "react";

/**
 * The elements of one kind in what a server component returned, wherever
 * they are: children, and what is handed on in any other prop.
 */
export function findElements<P>(
  node: unknown,
  type: (props: P) => ReactNode | Promise<ReactNode>,
): ReactElement<P>[] {
  if (Array.isArray(node)) return node.flatMap((n) => findElements(n, type));
  if (!isValidElement(node)) return [];
  return [
    ...(node.type === type ? [node as ReactElement<P>] : []),
    ...Object.values(node.props as object).flatMap((prop) =>
      findElements(prop, type),
    ),
  ];
}
