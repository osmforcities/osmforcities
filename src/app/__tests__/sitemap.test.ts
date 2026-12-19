import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { DEFAULT_SEO } from "@/lib/metadata";
import { prisma } from "@/lib/db";
import { MINUTE_MS } from "@/lib/time";
import sitemap from "../sitemap";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({ prisma: { dataset: { findMany: vi.fn() } } }));

const site = DEFAULT_SEO.siteUrl;
const LOCALES = AVAILABLE_LOCALES.length;

type Row = { areaId: number; templateId: string; lastEditedAt: Date | null; lastChecked: Date | null };

function storedDatasets(rows: Row[]) {
  vi.mocked(prisma.dataset.findMany).mockResolvedValue(rows as never);
}

function urlsFor(entries: Awaited<ReturnType<typeof sitemap>>, path: string) {
  return entries.filter((entry) => entry.url.endsWith(path));
}

describe("sitemap", () => {
  beforeEach(() => {
    vi.mocked(prisma.dataset.findMany).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lists the static pages once per locale", async () => {
    storedDatasets([]);

    const entries = await sitemap();

    expect(entries).toHaveLength(3 * LOCALES);
    expect(entries.map((entry) => entry.url)).toContain(`${site}/en/about`);
  });

  it("asks only for active datasets with features whose template is active and not deprecated", async () => {
    storedDatasets([]);

    await sitemap();

    expect(prisma.dataset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          dataCount: { gt: 0 },
          template: { isActive: true, deprecatesAt: null },
        },
      })
    );
  });

  it("lists a dataset with features once per locale, with hreflang alternates and its last edit", async () => {
    const lastEditedAt = new Date("2026-12-01T00:00:00Z");
    storedDatasets([{ areaId: 271110, templateId: "bicycle-parking", lastEditedAt, lastChecked: new Date() }]);

    const entries = urlsFor(await sitemap(), "/area/271110/dataset/bicycle-parking");

    expect(entries).toHaveLength(LOCALES);
    expect(entries[0]).toMatchObject({
      url: `${site}/${AVAILABLE_LOCALES[0]}/area/271110/dataset/bicycle-parking`,
      lastModified: lastEditedAt,
    });
    expect(Object.keys(entries[0].alternates!.languages!)).toEqual(AVAILABLE_LOCALES);
  });

  it("dates a dataset with no edit time by its last check", async () => {
    const lastChecked = new Date("2026-11-01T00:00:00Z");
    storedDatasets([{ areaId: 1, templateId: "benches", lastEditedAt: null, lastChecked }]);

    const [entry] = urlsFor(await sitemap(), "/area/1/dataset/benches");

    expect(entry.lastModified).toEqual(lastChecked);
  });

  it("lists an Area with listed datasets once per locale, dated by its newest dataset", async () => {
    storedDatasets([
      { areaId: 271110, templateId: "benches", lastEditedAt: new Date("2026-10-01T00:00:00Z"), lastChecked: null },
      { areaId: 271110, templateId: "trees", lastEditedAt: new Date("2026-12-01T00:00:00Z"), lastChecked: null },
    ]);

    const entries = urlsFor(await sitemap(), "/area/271110");

    expect(entries).toHaveLength(LOCALES);
    expect(entries[0].lastModified).toEqual(new Date("2026-12-01T00:00:00Z"));
  });

  it("lists only the Areas of listed datasets, each once per locale", async () => {
    storedDatasets([
      { areaId: 1, templateId: "benches", lastEditedAt: null, lastChecked: null },
      { areaId: 1, templateId: "trees", lastEditedAt: null, lastChecked: null },
      { areaId: 2, templateId: "benches", lastEditedAt: null, lastChecked: null },
    ]);

    const areaUrls = (await sitemap())
      .map((entry) => entry.url)
      .filter((url) => /\/area\/\d+$/.test(url));

    expect(areaUrls.sort()).toEqual(
      AVAILABLE_LOCALES.flatMap((locale) => [`${site}/${locale}/area/1`, `${site}/${locale}/area/2`]).sort()
    );
  });

  it("is the same with public datasets on or off", async () => {
    storedDatasets([{ areaId: 1, templateId: "benches", lastEditedAt: null, lastChecked: null }]);

    vi.stubEnv("PUBLIC_DATASETS", "true");
    const on = await sitemap();
    vi.stubEnv("PUBLIC_DATASETS", "false");
    const off = await sitemap();

    expect(on).toEqual(off);
  });

  it("over 50,000 URLs keeps the newest pages and logs a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pages = Math.ceil(50_000 / LOCALES);
    storedDatasets(
      Array.from({ length: pages }, (_, i) => ({
        areaId: 1,
        templateId: `t${i}`,
        lastEditedAt: new Date(Date.UTC(2020, 0, 1) + i * MINUTE_MS),
        lastChecked: null,
      }))
    );

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(entries.length).toBeLessThanOrEqual(50_000);
    expect(entries.length).toBeGreaterThan(50_000 - LOCALES);
    expect(urls).toContain(`${site}/en/about`);
    expect(urls).toContain(`${site}/en/area/1`);
    expect(urls).toContain(`${site}/en/area/1/dataset/t${pages - 1}`);
    expect(urls).not.toContain(`${site}/en/area/1/dataset/t0`);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
