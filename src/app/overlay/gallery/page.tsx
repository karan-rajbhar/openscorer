import { DEFAULT_OVERLAY_THEME } from "~/components/overlay/overlay-themes";
import { OverlayGallery } from "~/components/overlay/packages/gallery";

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? null;

export default async function OverlayGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const p = await searchParams;
  return (
    <OverlayGallery
      packageId={one(p.package) ?? DEFAULT_OVERLAY_THEME}
      element={one(p.element)}
      state={one(p.state)}
      data={one(p.data)}
      variant={one(p.variant)}
      kind={one(p.kind)}
      layout={one(p.layout)}
      colours={one(p.colours)}
      turn={one(p.turn)}
      bg={one(p.bg)}
    />
  );
}
