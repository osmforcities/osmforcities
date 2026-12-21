import type { MetadataRoute } from "next";
import { PROTECTED_ROUTES } from "@/lib/protected-routes";
import { routing } from "@/i18n/routing";
import { DEFAULT_SEO } from "@/lib/metadata";

const siteUrl = DEFAULT_SEO.siteUrl;

const disallowedRoutes = [...PROTECTED_ROUTES, "/enter"];

const disallowLocalized = routing.locales.flatMap((locale) =>
  disallowedRoutes.map((route) => `/${locale}${route}`)
);

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        disallow: ["/api/", ...disallowLocalized],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
