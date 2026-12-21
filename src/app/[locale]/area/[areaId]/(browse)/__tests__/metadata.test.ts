import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createTranslator } from "next-intl";
import { getAreaDetails } from "@/lib/area-details";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import type { Area } from "@/types/area";
import { generateMetadata as areaMetadata } from "../layout";
import { generateMetadata as topicMetadata } from "../topics/[slug]/[[...category]]/page";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/area-details", () => ({ getAreaDetails: vi.fn() }));
vi.mock("@/lib/area-templates", () => ({
  getActiveTemplates: async () => [
    { topicSlug: "mobility", categorySlug: "cycling" },
    { topicSlug: "mobility", categorySlug: "mobility" },
  ],
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { readFileSync } = await import("node:fs");
  const messages = JSON.parse(readFileSync("messages/en.json", "utf8"));
  return {
    getLocale: async () => "en",
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "en", messages, namespace }),
  };
});

const lisbon = { name: "Lisboa", names: { en: "Lisbon", pt: "Lisboa" } } as unknown as Area;

function forArea(areaId = "5400890") {
  return areaMetadata({ params: Promise.resolve({ areaId }) });
}

function forTopic(slug: string, category?: string[], areaId = "5400890") {
  return topicMetadata({ params: Promise.resolve({ areaId, slug, category }) });
}

function selfAndAllLocales(path: string) {
  return {
    canonical: expect.stringMatching(new RegExp(`/en${path}$`)),
    languages: {
      ...Object.fromEntries(
        AVAILABLE_LOCALES.map((locale) => [locale, expect.stringMatching(new RegExp(`/${locale}${path}$`))])
      ),
      "x-default": expect.stringMatching(new RegExp(`^https?://[^/]+${path}$`)),
    },
  };
}

describe("Area page metadata", () => {
  beforeEach(() => {
    vi.mocked(getAreaDetails).mockResolvedValue(lisbon);
  });

  it("keeps an Area with no stored details out of search indexes", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue(null);

    expect(await forArea()).toEqual({ robots: { index: false } });
    expect(getAreaDetails).toHaveBeenCalledWith(5400890, "en");
  });

  it("names the Area in the title and description, with a self canonical and every locale", async () => {
    const metadata = await forArea();

    expect(metadata).toMatchObject({
      title: "Lisbon - Datasets - OSM for Cities",
      description: expect.stringContaining("Lisbon"),
      alternates: selfAndAllLocales("/area/5400890"),
      robots: { index: true },
    });
  });
});

describe("topic and category page metadata", () => {
  beforeEach(() => {
    vi.mocked(getAreaDetails).mockResolvedValue(lisbon);
  });

  it("names the topic and the Area, with a self canonical and every locale", async () => {
    expect(await forTopic("mobility")).toMatchObject({
      title: "Mobility in Lisbon - OSM for Cities",
      description: expect.stringMatching(/Mobility.*Lisbon/),
      alternates: selfAndAllLocales("/area/5400890/topics/mobility"),
      robots: { index: true },
    });
  });

  it("names the category on a category page, with its own canonical", async () => {
    expect(await forTopic("mobility", ["cycling"])).toMatchObject({
      title: "Bicycle in Lisbon - OSM for Cities",
      description: expect.stringMatching(/Bicycle.*Lisbon/),
      alternates: selfAndAllLocales("/area/5400890/topics/mobility/cycling"),
    });
  });

  it("points the topic's own slug as a category at the topic page", async () => {
    expect((await forTopic("mobility", ["mobility"])).alternates).toEqual(
      selfAndAllLocales("/area/5400890/topics/mobility")
    );
  });

  it("gives the Area, topic and category pages different descriptions", async () => {
    const descriptions = [
      (await forArea()).description,
      (await forTopic("mobility")).description,
      (await forTopic("mobility", ["cycling"])).description,
    ];
    expect(new Set(descriptions).size).toBe(3);
  });

  it.each([
    ["an unknown topic", "no-such-topic", undefined],
    ["an unknown category", "mobility", ["no-such-category"]],
    ["extra path segments", "mobility", ["cycling", "extra"]],
  ])("throws notFound for %s, so the page claims no canonical", async (_, slug, category) => {
    await expect(forTopic(slug, category)).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("leaves the layout's noindex in place for an Area with no stored details", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue(null);
    expect(await forTopic("mobility")).toEqual({});
  });
});

describe("Area and topic meta description messages", () => {
  it.each(AVAILABLE_LOCALES)("name the Area, and the topic where there is one, in %s", (locale) => {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    const seo = createTranslator({ locale, messages, namespace: "SEO" });
    const areaPage = createTranslator({ locale, messages, namespace: "AreaPage" });

    expect(seo("area.title", { area: "Lisbon" })).toContain("Lisbon");
    expect(seo("area.description", { area: "Lisbon" })).toContain("Lisbon");
    const topicDescription = areaPage("topicMetaDescription", { topic: "Mobility", area: "Lisbon" });
    expect(topicDescription).toContain("Mobility");
    expect(topicDescription).toContain("Lisbon");
  });
});
