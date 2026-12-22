import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { AVAILABLE_LOCALES, LOCALES } from "../src/i18n/constants";
import { cleanupTestAreas } from "./utils/auth";

const SITEMAP_AREA_ID = 900_000_433;

// The Area the mock Nominatim answers any search term with
const SEARCHED_AREA_PATH = "/area/54321";
const AREA_BRANCH_HEADS = {
  en: [
    {
      path: SEARCHED_AREA_PATH,
      title: "São Paulo, State of São Paulo - Datasets - OSM for Cities",
      description: /^Browse OpenStreetMap datasets for São Paulo by topic/,
    },
    {
      path: `${SEARCHED_AREA_PATH}/topics/mobility`,
      title: "Mobility in São Paulo, State of São Paulo - OSM for Cities",
      description: /^Browse OpenStreetMap datasets for Mobility in São Paulo /,
    },
    {
      path: `${SEARCHED_AREA_PATH}/topics/mobility/cycling`,
      title: "Bicycle in São Paulo, State of São Paulo - OSM for Cities",
      description: /^Browse OpenStreetMap datasets for Bicycle in São Paulo /,
    },
    {
      path: `${SEARCHED_AREA_PATH}/dataset/bicycle-parking`,
      title: "Bicycle parking in São Paulo, State of São Paulo - OSM for Cities",
      description: /^Bicycle parking in São Paulo, on a map/,
    },
  ],
  "pt-BR": [
    {
      path: SEARCHED_AREA_PATH,
      title: "São Paulo, State of São Paulo - Conjuntos de Dados - OSM for Cities",
      description: /^Navegue pelos conjuntos de dados do OpenStreetMap de São Paulo por tema/,
    },
    {
      path: `${SEARCHED_AREA_PATH}/topics/mobility`,
      title: "Mobilidade em São Paulo, State of São Paulo - OSM for Cities",
      description: /^Navegue pelos conjuntos de dados do OpenStreetMap de Mobilidade em São Paulo /,
    },
    {
      path: `${SEARCHED_AREA_PATH}/topics/mobility/cycling`,
      title: "Bicicleta em São Paulo, State of São Paulo - OSM for Cities",
      description: /^Navegue pelos conjuntos de dados do OpenStreetMap de Bicicleta em São Paulo /,
    },
    {
      path: `${SEARCHED_AREA_PATH}/dataset/bicycle-parking`,
      title: "Estacionamento para bicicletas em São Paulo, State of São Paulo - OSM for Cities",
      description: /^Estacionamento para bicicletas em São Paulo, em um mapa/,
    },
  ],
};

test.describe("SEO Implementation", () => {
  test.describe("English Locale (en)", () => {
    test("should have correct meta tags on home page", async ({ page }) => {
      await page.goto("/en");

      // Title and description
      await expect(page).toHaveTitle(/OSM for Cities/);
      const metaDescription = page
        .locator('meta[name="description"]')
        ;
      await expect(metaDescription).toHaveAttribute("content", /Search any city, browse 200\+ urban infrastructure categories/);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://osmforcities.org/en");

      for (const locale of AVAILABLE_LOCALES) {
        await expect(page.locator(`link[rel="alternate"][hreflang="${locale}"]`)).toHaveAttribute(
          "href",
          `https://osmforcities.org/${locale}`
        );
      }
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
        "href",
        /^https:\/\/osmforcities\.org\/?$/
      );
    });

    test("should have structured data (JSON-LD) on home page", async ({ page }) => {
      await page.goto("/en");

      // Check for Organization schema
      const orgSchema = await page.evaluate(() => {
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
        const orgScript = scripts.find(s => {
          try {
            const data = JSON.parse(s.textContent || '');
            return data['@type'] === 'Organization';
          } catch {
            return false;
          }
        });
        return orgScript ? JSON.parse(orgScript.textContent || '') : null;
      });

      expect(orgSchema).toBeTruthy();
      expect(orgSchema["@type"]).toBe("Organization");
      expect(orgSchema.name).toBeTruthy();
      expect(orgSchema.url).toBeTruthy();

      const webPage = JSON.parse((await page.locator("#structured-data-webpage").textContent()) ?? "");
      const breadcrumb = JSON.parse((await page.locator("#structured-data-breadcrumb").textContent()) ?? "");
      expect(webPage.url).toBe("https://osmforcities.org/en");
      expect(breadcrumb.itemListElement[0].item).toBe("https://osmforcities.org/en");
    });

    test("should have correct meta tags on about page", async ({ page }) => {
      await page.goto("/en/about");

      await expect(page).toHaveTitle(/About/);

      const breadcrumb = JSON.parse((await page.locator("#structured-data-breadcrumb").textContent()) ?? "");
      expect(breadcrumb.itemListElement.map((entry: { item: string }) => entry.item)).toEqual([
        "https://osmforcities.org/en",
        "https://osmforcities.org/en/about",
      ]);

      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canonical).toMatch(/https:\/\/osmforcities\.org\/en\/about\/?/);
    });
  });

  test.describe("Portuguese Locale (pt-BR)", () => {
    test("should have correct meta tags on home page", async ({ page }) => {
      await page.goto("/pt-BR");

      // Title and description
      await expect(page).toHaveTitle(/OSM for Cities/);
      const metaDescription = page
        .locator('meta[name="description"]')
        ;
      await expect(metaDescription).toHaveAttribute("content", /Pesquise qualquer cidade, navegue por 200\+ categorias de infraestrutura urbana/);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://osmforcities.org/pt-BR");
      await expect(page.locator('link[rel="alternate"][hreflang="pt-BR"]')).toHaveAttribute(
        "href",
        "https://osmforcities.org/pt-BR"
      );
    });

    test("should have structured data (JSON-LD) on home page", async ({ page }) => {
      await page.goto("/pt-BR");

      const orgSchema = await page.evaluate(() => {
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
        const orgScript = scripts.find(s => {
          try {
            const data = JSON.parse(s.textContent || '');
            return data['@type'] === 'Organization';
          } catch {
            return false;
          }
        });
        return orgScript ? JSON.parse(orgScript.textContent || '') : null;
      });

      expect(orgSchema).toBeTruthy();
      expect(orgSchema["@type"]).toBe("Organization");
    });
  });

  test.describe("Area, topic, category and Dataset pages", () => {
    test.beforeAll(async ({ request }) => {
      // A search stores the Areas it returns, unless the answer comes from the search cache
      const search = await request.get(`/api/areas/search?lang=en&q=seo%20${Date.now()}`);
      expect(search.ok()).toBe(true);
    });

    for (const [locale, heads] of Object.entries(AREA_BRANCH_HEADS)) {
      for (const { path, title, description } of heads) {
        test(`/${locale}${path} describes itself and links every locale`, async ({ page }) => {
          await page.goto(`/${locale}${path}`);

          await expect(page).toHaveTitle(title);
          await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", description);
          await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
            "href",
            `https://osmforcities.org/${locale}${path}`
          );
          for (const alternate of AVAILABLE_LOCALES) {
            await expect(page.locator(`link[rel="alternate"][hreflang="${alternate}"]`)).toHaveAttribute(
              "href",
              `https://osmforcities.org/${alternate}${path}`
            );
          }
          await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
            "href",
            `https://osmforcities.org${path}`
          );
        });
      }
    }

    for (const { path } of AREA_BRANCH_HEADS.en) {
      test(`/en${path} source holds no analytics-only URL for crawlers to follow`, async ({ request }) => {
        const html = await (await request.get(`/en${path}`)).text();

        expect(html).toContain(path);
        expect(html).not.toMatch(/\/area\/[^"\\]*\/(view|upsell)\b/);
      });
    }
  });

  test.describe("robots.txt", () => {
    test("should block API routes and protected routes", async ({ request }) => {
      const response = await request.get("/robots.txt");
      const text = await response.text();

      // Should disallow API routes
      expect(text).toContain("Disallow: /api/");

      // Should disallow protected routes for all locales
      expect(text).toContain("Disallow: /en/dashboard");
      expect(text).toContain("Disallow: /pt-BR/dashboard");
      expect(text).toContain("Disallow: /es/dashboard");
      expect(text).toContain("Disallow: /fr/dashboard");
      expect(text).toContain("Disallow: /en/preferences");
      expect(text).toContain("Disallow: /pt-BR/preferences");
      expect(text).toContain("Disallow: /es/preferences");
      expect(text).toContain("Disallow: /fr/preferences");

      // Should reference sitemap
      expect(text).toContain("Sitemap:");
    });
  });

  test.describe("sitemap.xml", () => {
    // Seeded before any sitemap request: the server caches the sitemap for a day.
    test.beforeAll(async () => {
      const prisma = new PrismaClient();
      try {
        await prisma.area.create({ data: { id: SITEMAP_AREA_ID, name: "Test City" } });
        await prisma.dataset.create({
          data: {
            areaId: SITEMAP_AREA_ID,
            templateId: "bicycle-parking",
            cityName: "Test City",
            isFeatured: true,
            dataCount: 3,
          },
        });
      } finally {
        await prisma.$disconnect();
      }
    });

    test.afterAll(cleanupTestAreas);

    test("the index names the static file, which lists public pages for all locales", async ({ request }) => {
      const index = await (await request.get("/sitemap.xml")).text();
      expect(index).toContain("<loc>https://osmforcities.org/sitemaps/static.xml</loc>");

      const response = await request.get("/sitemaps/static.xml");
      expect(response.headers()["content-type"]).toBe("application/xml");
      const text = await response.text();

      expect(text).toContain("<loc>https://osmforcities.org/en</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/pt-BR</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/es</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/fr</loc>");

      // Should include about page for all locales
      expect(text).toContain("<loc>https://osmforcities.org/en/about</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/pt-BR/about</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/es/about</loc>");
      expect(text).toContain("<loc>https://osmforcities.org/fr/about</loc>");

      expect(text).toContain("<loc>https://osmforcities.org/en/privacy</loc>");
    });

    test("lists a featured dataset with features and its Area", async ({ request }) => {
      const index = await (await request.get("/sitemap.xml")).text();
      expect(index).toContain("<loc>https://osmforcities.org/sitemaps/areas-1.xml</loc>");
      expect(index).toContain("<loc>https://osmforcities.org/sitemaps/datasets-1.xml</loc>");

      const areas = await (await request.get("/sitemaps/areas-1.xml")).text();
      expect(areas).toContain(`<loc>https://osmforcities.org/en/area/${SITEMAP_AREA_ID}</loc>`);

      const datasets = await (await request.get("/sitemaps/datasets-1.xml")).text();
      expect(datasets).toContain(
        `<loc>https://osmforcities.org/en/area/${SITEMAP_AREA_ID}/dataset/bicycle-parking</loc>`
      );
    });
  });

  test.describe("Document language and direction", () => {
    for (const locale of AVAILABLE_LOCALES) {
      test(`${locale} sets lang and dir on <html> from the locale registry`, async ({ page }) => {
        await page.goto(`/${locale}`);
        const html = page.locator("html");
        await expect(html).toHaveAttribute("lang", locale);
        await expect(html).toHaveAttribute("dir", LOCALES[locale].dir);
      });
    }
  });
});
