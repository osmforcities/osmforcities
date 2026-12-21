import { unstable_cache } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CATALOG_FILTER } from "@/lib/dataset-catalog-filter";
import { EXPLORE_SECTION_PATHS } from "@/lib/dataset-section-select";
import { DEFAULT_SEO } from "@/lib/metadata";
import { buildLocaleUrls } from "@/lib/utils";

// Keeps a file far under the protocol's 50,000 URLs and 50 MB, https://www.sitemaps.org/protocol.html
export const PAGES_PER_FILE = 500;

const siteUrl = DEFAULT_SEO.siteUrl;
const BUILD_TIME = process.env.BUILD_TIME || new Date().toISOString();
const STATIC_ROUTES = ["/", "/about", "/privacy", "/explore", ...Object.values(EXPLORE_SECTION_PATHS)];
const FILE_NAME = /^(areas|datasets)-([1-9]\d*)\.xml$/;

const LISTED_DATASET = {
  isActive: true,
  dataCount: { gt: 0 },
  template: { isActive: true, deprecatesAt: null },
  ...CATALOG_FILTER,
} satisfies Prisma.DatasetWhereInput;

type Page = { path: string; lastModified?: string };
type PageKind = "areas" | "datasets";

function lastUpdate(lastEditedAt: Date | null, lastChecked: Date | null) {
  return (lastEditedAt ?? lastChecked)?.toISOString();
}

const countPages = unstable_cache(
  async (): Promise<Record<PageKind, number>> => {
    const [areas, datasets] = await Promise.all([
      prisma.area.count({ where: { datasets: { some: LISTED_DATASET } } }),
      prisma.dataset.count({ where: LISTED_DATASET }),
    ]);
    return { areas, datasets };
  },
  ["sitemap-counts"],
  { revalidate: 86_400 }
);

const areaPages = unstable_cache(
  async (fileIndex: number): Promise<Page[]> => {
    const areas = await prisma.dataset.groupBy({
      by: ["areaId"],
      where: LISTED_DATASET,
      _max: { lastEditedAt: true, lastChecked: true },
      orderBy: { areaId: "asc" },
      skip: fileIndex * PAGES_PER_FILE,
      take: PAGES_PER_FILE,
    });
    return areas.map(({ areaId, _max }) => ({
      path: `/area/${areaId}`,
      lastModified: lastUpdate(_max.lastEditedAt, _max.lastChecked),
    }));
  },
  ["sitemap-areas"],
  { revalidate: 86_400 }
);

const datasetPages = unstable_cache(
  async (fileIndex: number): Promise<Page[]> => {
    const datasets = await prisma.dataset.findMany({
      where: LISTED_DATASET,
      select: { areaId: true, templateId: true, lastEditedAt: true, lastChecked: true },
      orderBy: [{ areaId: "asc" }, { templateId: "asc" }],
      skip: fileIndex * PAGES_PER_FILE,
      take: PAGES_PER_FILE,
    });
    return datasets.map(({ areaId, templateId, lastEditedAt, lastChecked }) => ({
      path: `/area/${areaId}/dataset/${templateId}`,
      lastModified: lastUpdate(lastEditedAt, lastChecked),
    }));
  },
  ["sitemap-datasets"],
  { revalidate: 86_400 }
);

function escapeXml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function urlEntries({ path, lastModified }: Page) {
  const localeUrls = Object.entries(buildLocaleUrls(siteUrl, path)).map(
    ([locale, url]) => [locale, escapeXml(url)] as const
  );
  const alternates = localeUrls
    .map(([locale, url]) => `<xhtml:link rel="alternate" hreflang="${locale}" href="${url}"/>`)
    .join("");
  const lastmod = lastModified ? `<lastmod>${lastModified}</lastmod>` : "";
  return localeUrls.map(([, url]) => `<url><loc>${url}</loc>${alternates}${lastmod}</url>`);
}

function fileCount(pages: number) {
  return Math.ceil(pages / PAGES_PER_FILE);
}

export async function sitemapIndexXml(): Promise<string> {
  const counts = await countPages();
  const names = [
    "static",
    ...(["areas", "datasets"] as const).flatMap((kind) =>
      Array.from({ length: fileCount(counts[kind]) }, (_, i) => `${kind}-${i + 1}`)
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${names.map((name) => `<sitemap><loc>${siteUrl}/sitemaps/${name}.xml</loc></sitemap>`).join("\n")}
</sitemapindex>`;
}

async function filePages(name: string): Promise<Page[] | null> {
  if (name === "static.xml") return STATIC_ROUTES.map((path) => ({ path, lastModified: BUILD_TIME }));
  const match = FILE_NAME.exec(name);
  if (!match) return null;
  const kind = match[1] as PageKind;
  const fileIndex = Number(match[2]) - 1;
  if (fileIndex >= fileCount((await countPages())[kind])) return null;
  return kind === "areas" ? areaPages(fileIndex) : datasetPages(fileIndex);
}

export async function sitemapFileXml(name: string): Promise<string | null> {
  const pages = await filePages(name);
  if (!pages) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages.flatMap(urlEntries).join("\n")}
</urlset>`;
}

export function xmlResponse(xml: string | null): Response {
  if (!xml) return new Response("Not Found", { status: 404 });
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}
