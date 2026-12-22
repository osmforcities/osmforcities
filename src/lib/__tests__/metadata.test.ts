import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { getLocalizedMetadata } from "../metadata";
import type { Locale } from "@/i18n/routing";
import { AVAILABLE_LOCALES } from "@/i18n/constants";

// Mock DEFAULT_SEO to control siteUrl in tests
vi.mock("../metadata", async () => {
  const actual = await vi.importActual("../metadata");
  const originalModule = actual as typeof import("../metadata");
  return {
    ...originalModule,
    DEFAULT_SEO: {
      ...originalModule.DEFAULT_SEO,
      siteUrl: "https://osmforcities.org",
    },
    getLocalizedMetadata: originalModule.getLocalizedMetadata,
  };
});

describe("getLocalizedMetadata", () => {
  const siteUrl = "https://osmforcities.org";

  describe("canonical URL construction", () => {
    it("should include locale prefix for English", () => {
      const metadata = getLocalizedMetadata("en", {
        title: "Test",
        description: "Test",
        path: "/about",
      });

      expect(metadata.metadataBase).toEqual(new URL(siteUrl));
      expect(metadata.alternates?.canonical).toBe(`${siteUrl}/en/about`);
      expect(metadata.openGraph?.url).toBe(`${siteUrl}/en/about`);
    });

    it("should include locale prefix for pt-BR", () => {
      const metadata = getLocalizedMetadata("pt-BR" as Locale, {
        title: "Test",
        description: "Test",
        path: "/about",
      });

      expect(metadata.metadataBase).toEqual(new URL(siteUrl));
      expect(metadata.alternates?.canonical).toBe(`${siteUrl}/pt-BR/about`);
      expect(metadata.openGraph?.url).toBe(`${siteUrl}/pt-BR/about`);
    });

    it("should include locale prefix for Spanish", () => {
      const metadata = getLocalizedMetadata("es" as Locale, {
        title: "Test",
        description: "Test",
        path: "/about",
      });

      expect(metadata.metadataBase).toEqual(new URL(siteUrl));
      expect(metadata.alternates?.canonical).toBe(`${siteUrl}/es/about`);
      expect(metadata.openGraph?.url).toBe(`${siteUrl}/es/about`);
    });

    it("should include hreflang links for all locales", () => {
      const metadata = getLocalizedMetadata("en", {
        title: "Test",
        description: "Test",
        path: "/about",
      });

      expect(metadata.alternates?.languages).toEqual({
        ...Object.fromEntries(
          AVAILABLE_LOCALES.map((locale) => [locale, `${siteUrl}/${locale}/about`])
        ),
        "x-default": `${siteUrl}/about`,
      });
    });

    it("points x-default at the unprefixed path, the URL that redirects to the visitor's locale", () => {
      expect(
        getLocalizedMetadata("fr" as Locale, { title: "Test", description: "Test", path: "/area/271110/dataset/mast" })
          .alternates?.languages
      ).toMatchObject({ "x-default": `${siteUrl}/area/271110/dataset/mast` });
    });

    it("names the home page per locale without a trailing slash, the URL that does not redirect", () => {
      const metadata = getLocalizedMetadata("pt-BR" as Locale, { title: "Test", description: "Test", path: "/" });

      expect(metadata.alternates?.canonical).toBe(`${siteUrl}/pt-BR`);
      expect(metadata.openGraph?.url).toBe(`${siteUrl}/pt-BR`);
      expect(metadata.alternates?.languages).toEqual({
        ...Object.fromEntries(AVAILABLE_LOCALES.map((locale) => [locale, `${siteUrl}/${locale}`])),
        "x-default": `${siteUrl}/`,
      });
    });

    it("points the home page x-default at the site root", () => {
      expect(
        getLocalizedMetadata("en", { title: "Test", description: "Test", path: "/" }).alternates?.languages
      ).toMatchObject({ "x-default": `${siteUrl}/` });
      expect(
        getLocalizedMetadata("en", { title: "Test", description: "Test" }).alternates?.languages
      ).toMatchObject({ "x-default": `${siteUrl}/` });
    });
  });
});

describe("fixed page descriptions", () => {
  it.each(AVAILABLE_LOCALES)("stay within 160 characters in %s", (locale) => {
    const { SEO } = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    const descriptions: Record<string, string> = {
      home: SEO.home.description,
      about: SEO.about.description,
      privacy: SEO.privacy.description,
      ...SEO.exploreDescription,
    };
    const tooLong = Object.entries(descriptions).filter(([, text]) => text.length > 160);
    expect(tooLong).toEqual([]);
  });
});
