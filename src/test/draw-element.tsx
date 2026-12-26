import { render } from "@testing-library/react";
import { OverlayElement } from "~/components/overlay/packages/element";
import {
  galleryElementProps,
  galleryStateOf,
  type GalleryOptions,
} from "~/components/overlay/packages/gallery";
import { OverlayPackageScope } from "~/components/overlay/packages/registry";
import type {
  OverlayElementId,
  OverlayElementProps,
} from "~/components/overlay/packages/types";

/**
 * One of the stream's graphics as a look draws it, from the gallery's match
 * or what is given in place of it: every word on it, in the order they
 * stand, and its HTML.
 */
export function drawElement<E extends OverlayElementId>(
  look: string,
  id: E,
  options: Partial<GalleryOptions> = {},
  given: Partial<OverlayElementProps[E]> = {},
) {
  const props = {
    ...galleryElementProps(id, { state: galleryStateOf(id), ...options }),
    ...given,
  };
  const { container, unmount } = render(
    <OverlayPackageScope theme={look} state={props.state}>
      <OverlayElement id={id} present props={props} />
    </OverlayPackageScope>,
  );
  const words: string[] = [];
  const read = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) words.push(node.textContent!.trim());
    else if (node.nodeName !== "STYLE") node.childNodes.forEach(read);
  };
  read(container);
  const html = container.innerHTML;
  unmount();
  return { words: words.filter(Boolean).join(" "), html };
}
