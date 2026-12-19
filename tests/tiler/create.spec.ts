import { test, expect } from "../test-setup";
import { PrismaClient } from "@prisma/client";
import {
  cleanupTestUser,
  createTestUser,
  setupAuthenticationWithLogin,
  TestUser,
} from "../utils/auth";
import {
  AMSTERDAM,
  archiveRequest,
  mockTilerControl,
  OVER_CAP_COUNT,
} from "../utils/tiler";

const TEMPLATE_ID = "fountains";

test.describe("Tiles-only dataset creation", () => {
  const prisma = new PrismaClient();
  let user: TestUser;

  // The over-cap verdict outlives the dataset and would steer a later spec on
  // the same area and template
  test.afterEach(async ({ page }) => {
    await mockTilerControl(page, { reset: true });
    await prisma.areaSizeCheck.deleteMany({
      where: { areaId: AMSTERDAM, templateId: TEMPLATE_ID },
    });
    if (user) await cleanupTestUser(user.id);
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("goes from bake to a map read from the archive", async ({ page }) => {
    expect((await mockTilerControl(page, { reset: true })).ok()).toBe(true);
    await mockTilerControl(page, { overpassCount: OVER_CAP_COUNT });

    user = await createTestUser(prisma);
    await setupAuthenticationWithLogin(page, user);

    await page.goto(`/en/area/${AMSTERDAM}/dataset/${TEMPLATE_ID}`);
    const waitPage = page.getByTestId("dataset-baking-page");
    await expect(waitPage).toBeVisible();

    const { tilesJobId } = await prisma.dataset.findFirstOrThrow({
      where: { areaId: AMSTERDAM, templateId: TEMPLATE_ID },
      select: { tilesJobId: true },
    });
    expect(tilesJobId).toBeTruthy();

    await mockTilerControl(page, {
      jobId: tilesJobId,
      state: "baking",
      progress: { stage: "baking", pct: 40 },
    });
    await expect(waitPage).toContainText("Building the map");
    await expect(waitPage).not.toContainText("40%");

    // The wait page's tiles-status request reconciles the finished bake, then
    // the page swaps to the map in place: a reload would fire "load" again
    let reloaded = false;
    page.on("load", () => (reloaded = true));
    const archive = archiveRequest(page, String(tilesJobId));
    await mockTilerControl(page, { jobId: tilesJobId, state: "done" });
    expect((await archive).ok()).toBe(true);
    await expect(waitPage).toBeHidden();
    await expect(
      page.getByRole("region", { name: "Dataset statistics" })
    ).toBeVisible();
    expect(reloaded).toBe(false);
  });

  test("an under-cap dataset stores no geojson and maps once its bake lands", async ({
    page,
  }) => {
    // The fixture's own count: well under the cap
    expect((await mockTilerControl(page, { reset: true })).ok()).toBe(true);

    user = await createTestUser(prisma);
    await setupAuthenticationWithLogin(page, user);

    await page.goto(`/en/area/${AMSTERDAM}/dataset/${TEMPLATE_ID}`);
    const waitPage = page.getByTestId("dataset-baking-page");
    await expect(waitPage).toBeVisible();

    const created = await prisma.dataset.findFirstOrThrow({
      where: { areaId: AMSTERDAM, templateId: TEMPLATE_ID },
      select: { id: true, geojson: true, tilesJobId: true },
    });
    expect(created.geojson).toBeNull();

    const archive = archiveRequest(page, String(created.tilesJobId));
    await mockTilerControl(page, { jobId: created.tilesJobId, state: "done" });
    expect((await archive).ok()).toBe(true);
    await expect(waitPage).toBeHidden();

    // The download is the bake's GeoJSON copy, not the column
    const baked = await prisma.dataset.findUniqueOrThrow({
      where: { id: created.id },
      select: { geojson: true },
    });
    expect(baked.geojson).toBeNull();
    const download = await page.request.get(
      `/api/datasets/${created.id}/export`
    );
    expect(download.ok()).toBe(true);
    expect((await download.json()).features).toHaveLength(1);
  });
});
