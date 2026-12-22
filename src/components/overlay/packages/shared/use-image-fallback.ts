"use client";

import { useState } from "react";

/**
 * Whether to show an image at `url`: true until it fails to load; a new
 * url is tried again. For packages drawing their own markup.
 */
export function useImageFallback(url: string | null | undefined): {
  show: boolean;
  onError: () => void;
} {
  const [failed, setFailed] = useState<string | null>(null);
  return {
    show: !!url && failed !== url,
    onError: () => setFailed(url ?? null),
  };
}
