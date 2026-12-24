import type { Metadata } from "next";

/**
 * A page's link preview (Open Graph / Twitter): its title and description
 * and the card image its route draws at `<url>/og` (1200x630), as the
 * match page has. That image is kept for up to a day on its way, so its
 * address says what it shows: another name is another image.
 */
export function linkPreview({
  title,
  description,
  url,
  imageUrl = `${url}/og?v=${encodeURIComponent(title)}`,
}: {
  title: string;
  description: string;
  url: string;
  /** The card's address when more than the title can change it (the match's score). */
  imageUrl?: string;
}): Metadata {
  const image = { url: imageUrl, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "OpenScorer",
      url,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
  };
}
