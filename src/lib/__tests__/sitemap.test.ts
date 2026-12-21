import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { DEFAULT_SEO } from "@/lib/metadata";
import { prisma } from "@/lib/db";
import { CATALOG_FILTER } from "@/lib/dataset-catalog-filter";
import { PAGES_PER_FILE, sitemapFileXml, sitemapIndexXml } from "@/lib/sitemap";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
    area: { count: vi.fn() },
  },
}));

const site = DEFAULT_SEO.siteUrl;

type Row = { areaId: number; templateId: string; lastEditedAt: Date | null; lastChecked: Date | null };
type Page = { skip: number; take: number };

function row(areaId: number, templateId: string, lastEditedAt: string | null = null): Row {
  return { areaId, templateId, lastEditedAt: lastEditedAt ? new Date(lastEditedAt) : null, lastChecked: null };
}

function maxDate(dates: (Date | null)[]) {
  return dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null);
}

function storedDatasets(rows: Row[]) {
  const areaIds = [...new Set(rows.map((r) => r.areaId))].sort((a, b) => a - b);
  vi.mocked(prisma.dataset.count).mockResolvedValue(rows.length);
  vi.mocked(prisma.area.count).mockResolvedValue(areaIds.length);
  vi.mocked(prisma.dataset.findMany).mockImplementation((async ({ skip, take }: Page) =>
    rows.slice(skip, skip + take)) as never);
  vi.mocked(prisma.dataset.groupBy).mockImplementation((async ({ skip, take }: Page) =>
    areaIds.slice(skip, skip + take).map((areaId) => {
      const own = rows.filter((r) => r.areaId === areaId);
      return {
        areaId,
        _max: { lastEditedAt: maxDate(own.map((r) => r.lastEditedAt)), lastChecked: maxDate(own.map((r) => r.lastChecked)) },
      };
    })) as never);
}

function urlBlocks(xml: string, path: string) {
  return (xml.match(/<url>.*?<\/url>/g) ?? []).filter((block) =>
    new RegExp(`<loc>${site}/[^/<]+${path}</loc>`).test(block)
  );
}

function indexFiles(xml: string) {
  return [...xml.matchAll(/<sitemap><loc>([^<]+)<\/loc>/g)].map((match) => match[1].replace(`${site}/sitemaps/`, ""));
}

const LISTED_DATASET = {
  isActive: true,
  dataCount: { gt: 0 },
  template: { isActive: true, deprecatesAt: null },
  ...CATALOG_FILTER,
};

describe("sitemap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("counts and lists only followed or featured, active datasets with features whose template is active and not deprecated", async () => {
    storedDatasets([row(1, "benches")]);

    await sitemapIndexXml();
    await sitemapFileXml("areas-1.xml");
    await sitemapFileXml("datasets-1.xml");

    expect(prisma.dataset.count).toHaveBeenCalledWith({ where: LISTED_DATASET });
    expect(prisma.area.count).toHaveBeenCalledWith({ where: { datasets: { some: LISTED_DATASET } } });
    expect(prisma.dataset.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: LISTED_DATASET }));
    expect(prisma.dataset.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: LISTED_DATASET }));
  });

  it("lists the static pages once per locale in the static file", async () => {
    storedDatasets([]);

    const xml = (await sitemapFileXml("static.xml"))!;

    expect(urlBlocks(xml, "")).toHaveLength(AVAILABLE_LOCALES.length);
    expect(urlBlocks(xml, "/about")).toHaveLength(AVAILABLE_LOCALES.length);
    expect(xml).toContain(`<loc>${site}/en/privacy</loc>`);
  });

  it("names the home page per locale without a trailing slash, in its loc and its alternates", async () => {
    storedDatasets([]);

    const xml = (await sitemapFileXml("static.xml"))!;

    expect(xml).toContain(`<loc>${site}/en</loc>`);
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="pt-BR" href="${site}/pt-BR"/>`);
    expect(xml).not.toMatch(new RegExp(`${site}/[^/"<]+/["<]`));
  });

  it("lists Explore and each Explore list once per locale, with hreflang alternates for every locale", async () => {
    storedDatasets([]);

    const xml = (await sitemapFileXml("static.xml"))!;

    for (const path of [
      "/explore",
      "/explore/featured",
      "/explore/recently-edited",
      "/explore/most-saved",
      "/explore/most-contributors",
      "/explore/largest",
    ]) {
      const blocks = urlBlocks(xml, path);
      expect(blocks).toHaveLength(AVAILABLE_LOCALES.length);
      for (const block of blocks) {
        for (const locale of AVAILABLE_LOCALES) {
          expect(block).toContain(`<xhtml:link rel="alternate" hreflang="${locale}" href="${site}/${locale}${path}"/>`);
        }
      }
    }
  });

  it("with no listed datasets, the index names the static file only", async () => {
    storedDatasets([]);

    expect(indexFiles(await sitemapIndexXml())).toEqual(["static.xml"]);
    expect(await sitemapFileXml("areas-1.xml")).toBeNull();
    expect(await sitemapFileXml("datasets-1.xml")).toBeNull();
  });

  it("lists a dataset once per locale, with hreflang alternates for every locale and its last edit", async () => {
    storedDatasets([row(271110, "bicycle-parking", "2026-12-01T00:00:00Z")]);

    const blocks = urlBlocks((await sitemapFileXml("datasets-1.xml"))!, "/area/271110/dataset/bicycle-parking");

    expect(blocks).toHaveLength(AVAILABLE_LOCALES.length);
    for (const locale of AVAILABLE_LOCALES) {
      expect(blocks[0]).toContain(
        `<xhtml:link rel="alternate" hreflang="${locale}" href="${site}/${locale}/area/271110/dataset/bicycle-parking"/>`
      );
    }
    expect(blocks[0]).toContain(
      `<xhtml:link rel="alternate" hreflang="x-default" href="${site}/area/271110/dataset/bicycle-parking"/>`
    );
    expect(blocks[0]).toContain("<lastmod>2026-12-01T00:00:00.000Z</lastmod>");
  });

  it("names the site root as the home page x-default, without listing it as a page", async () => {
    storedDatasets([]);

    const xml = (await sitemapFileXml("static.xml"))!;

    expect(urlBlocks(xml, "")[0]).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${site}/"/>`);
    expect(xml).not.toContain(`<loc>${site}/</loc>`);
    expect(xml).not.toContain(`<loc>${site}/about</loc>`);
  });

  it("dates a dataset with no edit time by its last check", async () => {
    storedDatasets([
      { areaId: 1, templateId: "benches", lastEditedAt: null, lastChecked: new Date("2026-11-01T00:00:00Z") },
    ]);

    const [block] = urlBlocks((await sitemapFileXml("datasets-1.xml"))!, "/area/1/dataset/benches");

    expect(block).toContain("<lastmod>2026-11-01T00:00:00.000Z</lastmod>");
  });

  it("lists each Area with listed datasets once per locale, dated by its newest dataset", async () => {
    storedDatasets([
      row(1, "benches", "2026-10-01T00:00:00Z"),
      row(1, "trees", "2026-12-01T00:00:00Z"),
      row(2, "benches"),
    ]);

    const xml = (await sitemapFileXml("areas-1.xml"))!;
    const areaLocs = [...xml.matchAll(/<loc>[^<]+\/area\/(\d+)<\/loc>/g)].map((match) => match[1]);

    expect(areaLocs.sort()).toEqual(AVAILABLE_LOCALES.flatMap(() => ["1", "2"]).sort());
    expect(urlBlocks(xml, "/area/1")[0]).toContain("<lastmod>2026-12-01T00:00:00.000Z</lastmod>");
    expect(urlBlocks(xml, "/area/2")[0]).not.toContain("<lastmod>");
  });

  it("is the same with public datasets on or off", async () => {
    storedDatasets([row(1, "benches")]);

    vi.stubEnv("PUBLIC_DATASETS", "true");
    const on = [await sitemapIndexXml(), await sitemapFileXml("datasets-1.xml")];
    vi.stubEnv("PUBLIC_DATASETS", "false");
    const off = [await sitemapIndexXml(), await sitemapFileXml("datasets-1.xml")];

    expect(on).toEqual(off);
  });

  it("splits pages into files of PAGES_PER_FILE, under the protocol's 50,000 URLs, all named in the index", async () => {
    storedDatasets(Array.from({ length: PAGES_PER_FILE * 2 + 1 }, (_, i) => row(i, `t${i}`)));

    const files = indexFiles(await sitemapIndexXml());
    const third = (await sitemapFileXml("datasets-3.xml"))!;

    expect(files).toEqual([
      "static.xml",
      "areas-1.xml",
      "areas-2.xml",
      "areas-3.xml",
      "datasets-1.xml",
      "datasets-2.xml",
      "datasets-3.xml",
    ]);
    expect((await sitemapFileXml("datasets-2.xml"))!.match(/<url>/g)).toHaveLength(PAGES_PER_FILE * AVAILABLE_LOCALES.length);
    expect(third).toContain(`/area/${PAGES_PER_FILE * 2}/dataset/t${PAGES_PER_FILE * 2}</loc>`);
    expect(PAGES_PER_FILE * AVAILABLE_LOCALES.length).toBeLessThanOrEqual(50_000);
    expect(await sitemapFileXml("datasets-4.xml")).toBeNull();
  });

  it("does not serve an unknown file name", async () => {
    storedDatasets([row(1, "benches")]);

    for (const name of ["static", "datasets-1", "datasets-0.xml", "datasets-01.xml", "areas.xml", "1.xml", "../static.xml"]) {
      expect(await sitemapFileXml(name)).toBeNull();
    }
  });
});
