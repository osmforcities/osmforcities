import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { prisma } from "@/lib/db";
import { buildLocaleUrls } from "@/lib/utils";
import { DEFAULT_SEO } from "@/lib/metadata";

// A static sitemap would query the database during `next build`, which has none.
export const dynamic = "force-dynamic";

const siteUrl = DEFAULT_SEO.siteUrl;
const BUILD_TIME = process.env.BUILD_TIME || new Date().toISOString();
const ONE_DAY_SECONDS = 86_400;
// Per-file limit, https://www.sitemaps.org/protocol.html
const MAX_URLS = 50_000;

const PUBLIC_ROUTES = ["/", "/about", "/privacy"];

type Page = Omit<MetadataRoute.Sitemap[number], "url" | "alternates"> & { path: string };

function localeEntries({ path, ...fields }: Page): MetadataRoute.Sitemap {
  return AVAILABLE_LOCALES.map((locale) => ({
    url: `${siteUrl}/${locale}${path}`,
    ...fields,
    alternates: { languages: buildLocaleUrls(siteUrl, path) },
  }));
}

async function listedPages(): Promise<Page[]> {
  const datasets = await prisma.dataset.findMany({
    where: {
      isActive: true,
      dataCount: { gt: 0 },
      template: { isActive: true, deprecatesAt: null },
    },
    select: { areaId: true, templateId: true, lastEditedAt: true, lastChecked: true },
  });

  const areaUpdatedAt = new Map<number, number>();
  const datasetPages = datasets.map(({ areaId, templateId, lastEditedAt, lastChecked }) => {
    const updatedAt = (lastEditedAt ?? lastChecked)?.getTime() ?? 0;
    areaUpdatedAt.set(areaId, Math.max(updatedAt, areaUpdatedAt.get(areaId) ?? 0));
    return { path: `/area/${areaId}/dataset/${templateId}`, updatedAt };
  });
  const areaPages = [...areaUpdatedAt].map(([areaId, updatedAt]) => ({
    path: `/area/${areaId}`,
    updatedAt,
  }));

  return [...areaPages, ...datasetPages]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ path, updatedAt }) => ({
      path,
      ...(updatedAt > 0 && { lastModified: new Date(updatedAt) }),
    }));
}

async function buildSitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries = PUBLIC_ROUTES.flatMap((route) =>
    localeEntries({
      path: route,
      lastModified: new Date(BUILD_TIME),
      changeFrequency: "weekly",
      priority: route === "/" ? 1 : 0.8,
    })
  );

  const pages = await listedPages();
  const pageLimit = Math.floor((MAX_URLS - staticEntries.length) / AVAILABLE_LOCALES.length);
  if (pages.length > pageLimit) {
    console.warn(`sitemap: ${pages.length} pages exceed the ${MAX_URLS} URL limit, keeping the newest ${pageLimit}`);
  }

  return [...staticEntries, ...pages.slice(0, pageLimit).flatMap(localeEntries)];
}

export default unstable_cache(buildSitemap, ["sitemap"], { revalidate: ONE_DAY_SECONDS });
