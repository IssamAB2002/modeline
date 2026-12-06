export const siteConfig = {
  name: "Modeline",
  description: "الأزياء التراثية الجزائرية",
  homeDescription: "ملابس تقليدية راقية وملابس أطفال وإكسسوارات — أجمل ما في التراث الجزائري، يصل إلى بابك.",
  locale: "ar_DZ",
  ogImage: "/assets/image.png",
};

/**
 * Full metadata for a store page, matching the static page's <head>.
 * Next.js replaces (does not merge) a parent's openGraph object, so every
 * page builds the whole object here to keep og:image / og:locale.
 */
export function pageMetadata({ title, description, ogDescription }) {
  const fullTitle = title ? `${title} — ${siteConfig.name}` : `${siteConfig.name} — ${siteConfig.description}`;
  return {
    title: { absolute: fullTitle },
    description,
    openGraph: {
      type: "website",
      locale: siteConfig.locale,
      siteName: siteConfig.name,
      title: fullTitle,
      description: ogDescription || description,
      images: [{ url: siteConfig.ogImage }],
    },
    twitter: {
      card: "summary",
      title: fullTitle,
      description: ogDescription || description,
      images: [siteConfig.ogImage],
    },
  };
}
