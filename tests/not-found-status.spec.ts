import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { cleanupTestAreas } from "./utils/auth";

const AREA_ID = 900_001_054;
const AREA_PATH = `/en/area/${AREA_ID}`;
const NOINDEX = /<meta name="robots" content="noindex"\/>/;

test.describe.serial("topic and Dataset page status for signed-out visitors", () => {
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
    } finally {
      await prisma.$disconnect();
    }
  });

  test.afterAll(async () => {
    await cleanupTestAreas();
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
