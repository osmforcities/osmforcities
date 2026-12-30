import type { Metadata } from "next";
import type { Locale } from "@/i18n/routing";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { siteUrl } from "./urls";
import { buildHreflangUrls, buildLocaleUrl } from "./utils";

export interface PageMetadata {
  title: string;
  description: string;
  path?: string;
  noIndex?: boolean;
  ogImage?: string;
  jsonUrl?: string;
}

export const DEFAULT_SEO = {
  title: "OSM for Cities",
  description: "Search any city, browse 200+ urban infrastructure categories, and download data as GeoJSON. Built on OpenStreetMap.",
  siteUrl: siteUrl(),
  ogImage: "/og-image.png",
};

const SITE_URL = new URL(DEFAULT_SEO.siteUrl);

/**
 * Generate localized metadata with full SEO support
 */
export function getLocalizedMetadata(
  locale: Locale,
  pageConfig: PageMetadata,
): Metadata {
  const { title, description, path, noIndex, jsonUrl } = pageConfig;

  const url = buildLocaleUrl(DEFAULT_SEO.siteUrl, locale, path);

  const images = pageConfig.ogImage
    ? [{ url: `${DEFAULT_SEO.siteUrl}${pageConfig.ogImage}`, width: 1200, height: 630, alt: title }]
    : [{ url: `${DEFAULT_SEO.siteUrl}${DEFAULT_SEO.ogImage}`, width: 1200, height: 630, alt: DEFAULT_SEO.title }];

  return {
    title,
    description,
    metadataBase: SITE_URL,
    alternates: {
      canonical: url,
      languages: buildHreflangUrls(DEFAULT_SEO.siteUrl, path),
      ...(jsonUrl && { types: { "application/json": jsonUrl } }),
    },
    openGraph: {
      type: "website",
      siteName: DEFAULT_SEO.title,
      title,
      description,
      url,
      images,
      locale,
      alternateLocale: AVAILABLE_LOCALES.filter((l) => l !== locale) as Locale[],
    },
    robots: {
      index: !noIndex,
      follow: !noIndex,
    },
  };
}
