import { existsSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { exploreSectionMetadata } from "@/components/explore/explore-section-page";
import type { DatasetSectionKey } from "@/lib/dataset-section-select";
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
const SECTIONS: DatasetSectionKey[] = [
  "featured",
  "largest",
  "mostSaved",
  "mostContributors",
  "recentlyEdited",
];

describe("Explore metadata", () => {
  it("gives the Explore page a self canonical and a description of its own", async () => {
    const metadata = await exploreMetadata({ params });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/en/explore`);
    expect(metadata.description).toBe("Discover open data from cities worldwide");
  });

  it.each(SECTIONS)("points the %s canonical at its own route", async (section) => {
    const metadata = await exploreSectionMetadata(section, params);
    const path = String(metadata.alternates?.canonical).replace(`${SITE}/en`, "");
    expect(existsSync(`src/app/[locale]${path}/page.tsx`)).toBe(true);
  });
});
