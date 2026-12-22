"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A photo or logo that falls back to `fallback` (the initials) when it
 * cannot be loaded: a deleted or blocked link shows the initials, never a
 * broken-image icon. Client only for the error state; `Avatar` and
 * `TeamCrest` stay usable from server components.
 */
export function AvatarPhoto({
  src,
  className,
  fallback,
  alt = "",
  initials,
}: {
  src: string;
  className: string;
  fallback: React.ReactNode;
  alt?: string;
  /** What the report's PDF shows if the picture cannot be drawn there. */
  initials?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const photo = useRef<HTMLImageElement>(null);
  // One that failed before the page was interactive has no error to hear.
  useEffect(() => {
    const img = photo.current;
    if (!img?.complete || img.naturalWidth > 0) return;
    img.decode?.().catch(() => setFailed(src));
  }, [src]);
  if (failed === src) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={photo}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      data-initials={initials}
      className={className}
      onError={() => setFailed(src)}
    />
  );
}
