import { test, expect } from "../test-setup";
import { PrismaClient } from "@prisma/client";
import {
  cleanupTestUser,
  createTestUser,
  setupAuthenticationWithLogin,
  TestUser,
} from "../utils/auth";
import { AMSTERDAM, mockTilerControl, openMappedDataset } from "../utils/tiler";
import { DAY_MS } from "../../src/lib/time";

// The :3100 server runs with PUBLIC_DATASETS on; featured-datasets.spec covers it off
const TEMPLATE_ID = "atms";
const MISSING_TEMPLATE_ID = "playgrounds";
const FAILED_TEMPLATE_ID = "public-toilets";
const SIGN_IN_LINK = { name: "Sign in to see the map" };
const DATASET_VIEW = "[data-testid='dataset-sidebar-default']";

test.describe.serial("Signed-out visitors with public datasets on", () => {
  const prisma = new PrismaClient();
  let user: TestUser;

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    expect((await mockTilerControl(page, { reset: true })).ok()).toBe(true);
    user = await createTestUser(prisma);
    await setupAuthenticationWithLogin(page, user);
    await openMappedDataset(page, AMSTERDAM, TEMPLATE_ID);
    await expect(page.locator(DATASET_VIEW)).toBeVisible();
    await page.close();
  });

  test.afterAll(async () => {
    if (user) await cleanupTestUser(user.id);
    await prisma.$disconnect();
  });

  test("an existing dataset that is not featured shows its map", async ({ page }) => {
    const archive = page.waitForResponse((response) =>
      response.url().includes("/api/tiles/")
    );
    await page.goto(`/en/area/${AMSTERDAM}/dataset/${TEMPLATE_ID}`);

    expect((await archive).ok()).toBe(true);
    await expect(page.locator(DATASET_VIEW)).toBeVisible();
    await expect(page.getByRole("link", SIGN_IN_LINK)).toBeHidden();
  });

  test("a dataset that does not exist shows the sign-in page and is not created", async ({
    page,
  }) => {
    await page.goto(`/en/area/${AMSTERDAM}/dataset/${MISSING_TEMPLATE_ID}`);

    await expect(page.getByRole("link", SIGN_IN_LINK)).toBeVisible();
    expect(
      await prisma.dataset.count({
        where: { areaId: AMSTERDAM, templateId: MISSING_TEMPLATE_ID },
      })
    ).toBe(0);
  });

  test("a dataset whose bake failed shows its failed screen and starts no new bake", async ({
    page,
  }) => {
    const lastAttempted = new Date(Date.now() - DAY_MS);
    const failed = await prisma.dataset.create({
      data: {
        areaId: AMSTERDAM,
        templateId: FAILED_TEMPLATE_ID,
        cityName: "Amsterdam",
        dataCount: 12,
        tilesState: "failed",
        tilesError: "Tiler submit failed: 500",
        lastAttempted,
        consecutiveFailures: 1,
      },
    });

    try {
      await page.goto(`/en/area/${AMSTERDAM}/dataset/${FAILED_TEMPLATE_ID}`);

      await expect(page.getByTestId("dataset-failed-page")).toBeVisible();
      expect(
        await prisma.dataset.findUniqueOrThrow({
          where: { id: failed.id },
          select: { tilesState: true, lastAttempted: true },
        })
      ).toEqual({ tilesState: "failed", lastAttempted });
    } finally {
      await prisma.dataset.delete({ where: { id: failed.id } });
    }
  });
});
