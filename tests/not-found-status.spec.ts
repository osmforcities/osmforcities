import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { cleanupTestAreas } from "./utils/auth";

const AREA_ID = 900_001_054;
const AREA_PATH = `/en/area/${AREA_ID}`;
const RETIRED_TEMPLATE_ID = "test-retired-no-replacement";
const NOINDEX = /<meta name="robots" content="noindex"\/>/;

test.describe.serial("not-found pages return status 404 to signed-out visitors", () => {
  test.beforeAll(async () => {
    const prisma = new PrismaClient();
    try {
      await prisma.area.create({
        data: {
          id: AREA_ID,
          name: "Test City",
          details: {
            newestLookup: {
              id: AREA_ID,
              name: "Test City",
              displayName: "Test City",
              osmType: "relation",
              class: "boundary",
              type: "administrative",
              boundingBox: [0, 1, 0, 1],
            },
            localized: {},
          },
        },
      });
      const category = await prisma.category.upsert({
        where: { slug: "test" },
        create: { id: "cat-test", name: "Test", slug: "test" },
        update: {},
      });
      await prisma.template.create({
        data: {
          id: RETIRED_TEMPLATE_ID,
          name: "Retired Template",
          overpassQuery: '[out:json];node["amenity"](area.searchArea);out geom meta;',
          category: { connect: { id: category.id } },
          tags: ["amenity"],
          isActive: true,
          deprecatesAt: new Date(),
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test.afterAll(async () => {
    const prisma = new PrismaClient();
    try {
      await prisma.template.deleteMany({ where: { id: RETIRED_TEMPLATE_ID } });
      await prisma.category.deleteMany({ where: { slug: "test", templates: { none: {} } } });
    } finally {
      await prisma.$disconnect();
    }
    await cleanupTestAreas();
  });

  test("an unknown template on a Dataset page", async ({ request }) => {
    const response = await request.get(`${AREA_PATH}/dataset/no-such-template`);
    expect(response.status()).toBe(404);
    expect(await response.text()).toContain("Dataset Template Not Found");
  });

  test("a retired template with no replacement", async ({ request }) => {
    const response = await request.get(`${AREA_PATH}/dataset/${RETIRED_TEMPLATE_ID}`);
    expect(response.status()).toBe(404);
    expect(await response.text()).toContain("Dataset Template Not Found");
  });

  test("an unknown topic or category slug stays 200 but is kept out of search indexes", async ({
    request,
  }) => {
    for (const path of [`${AREA_PATH}/topics/no-such-topic`, `${AREA_PATH}/topics/mobility/no-such-category`]) {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(html).toMatch(NOINDEX);
      expect(html).not.toMatch(/<link rel="canonical" href="[^"]*no-such/);
    }
  });

  test("valid Dataset, Area and topic pages keep status 200 and stay indexable", async ({
    request,
  }) => {
    for (const path of [
      `${AREA_PATH}/dataset/bicycle-parking`,
      AREA_PATH,
      `${AREA_PATH}/topics/mobility`,
      `${AREA_PATH}/topics/mobility/cycling`,
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(await response.text(), path).not.toMatch(NOINDEX);
    }
  });
});
