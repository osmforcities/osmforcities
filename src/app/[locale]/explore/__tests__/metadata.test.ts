import { existsSync, readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { exploreSectionMetadata } from "@/components/explore/explore-section-page";
import { EXPLORE_SECTION_PATHS, type DatasetSectionKey } from "@/lib/dataset-section-select";
import { routing } from "@/i18n/routing";
import { generateMetadata as exploreMetadata } from "../page";

vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { readFileSync } = await import("node:fs");
  const messages = JSON.parse(readFileSync("messages/en.json", "utf8"));
  return {
    setRequestLocale: () => {},
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "en", messages, namespace }),
  };
});

const params = Promise.resolve({ locale: "en" as const });
const SITE = "https://osmforcities.org";

describe("Explore metadata", () => {
  it("gives the Explore page a self canonical", async () => {
    const metadata = await exploreMetadata({ params });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/en/explore`);
  });

  it.each(Object.entries(EXPLORE_SECTION_PATHS))(
    "points the %s canonical at its own route",
    async (section, path) => {
      expect(existsSync(`src/app/[locale]${path}/page.tsx`)).toBe(true);
      const metadata = await exploreSectionMetadata(section as DatasetSectionKey, params);
      expect(metadata.alternates?.canonical).toBe(`${SITE}/en${path}`);
    }
  );

  it("gives every Explore page a description of its own", async () => {
    const sections = Object.keys(EXPLORE_SECTION_PATHS) as DatasetSectionKey[];
    const pages = await Promise.all([
      exploreMetadata({ params }),
      ...sections.map((section) => exploreSectionMetadata(section, params)),
    ]);
    const descriptions = pages.map((metadata) => metadata.description);
    expect(new Set(descriptions).size).toBe(sections.length + 1);
  });

  it.each(routing.locales)("keeps every %s description within 160 characters", (locale) => {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    const tooLong = Object.entries<string>(messages.SEO.exploreDescription).filter(
      ([, text]) => text.length > 160
    );
    expect(tooLong).toEqual([]);
  });
});
