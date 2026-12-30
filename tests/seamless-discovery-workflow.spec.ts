import { test, expect } from "./test-setup";
import {
  createTestUser,
  cleanupTestUser,
  cleanupTestAreas,
  seedSavedDataset,
  setupAuthenticationWithLogin,
  type TestUser,
} from "./utils/auth";
import { PrismaClient } from "@prisma/client";
import { getLocalizedPath } from "./config";

// Note: the prior "full discovery workflow" happy-path test was removed. It
// wrapped its entire body in `if (await searchInput.isVisible())` and so
// silently passed testing nothing. Rewriting it as a real save-roundtrip test
// exposed a pre-existing async-state race in the save button (the same race
// that makes dataset-save-button.spec flaky) without adding coverage: the save
// roundtrip, search→navigation, and area rendering are each covered more
// reliably by dataset-save-button.spec, navbar.spec, and area-page.spec.

test.describe("Seamless Discovery Workflow", () => {
  let testUser: TestUser | undefined;

  test.beforeEach(async ({ page }) => {
    const prisma = new PrismaClient();
    testUser = await createTestUser(prisma);
    await prisma.$disconnect();

    // Use fast API-based authentication
    await setupAuthenticationWithLogin(page, testUser);
  });

  test.afterEach(async () => {
    if (testUser) {
      await cleanupTestUser(testUser.id);
      testUser = undefined;
    }
    await cleanupTestAreas();
  });

  test("should handle stable route navigation from dashboard", async ({
    page,
  }) => {
    // Create a test dataset and save it
    const dataset = await seedSavedDataset(testUser!.id);

    await page.goto(getLocalizedPath("/dashboard"));

    // Click on dataset card
    const datasetCard = page
      .getByTestId("saved-datasets-grid")
      .locator("a")
      .first();
    await datasetCard.click();

    // Should navigate to stable route
    const expectedUrl = `/en/area/${dataset.areaId}/dataset/${dataset.templateId}`;
    await expect(page).toHaveURL(expectedUrl);

    // Should show dataset page with proper content
    await expect(
      page.getByRole("heading", { name: new RegExp(dataset.template.name) })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back", exact: true })
    ).toBeVisible();
  });

  test("should maintain save state across navigation", async ({ page }) => {
    // Create a test dataset and save it
    const dataset = await seedSavedDataset(testUser!.id);

    // Navigate to dataset page
    const stableUrl = `/en/area/${dataset.areaId}/dataset/${dataset.templateId}`;
    await page.goto(stableUrl);

    // Should show unsave button (already saved) since we created a save record
    // Wait for page to load and button to appear
    const unwatchButton = page.getByTestId("dataset-unsave-button");
    await expect(unwatchButton).toBeVisible({ timeout: 10000 });

    // Navigate back to dashboard
    await page.goto(getLocalizedPath("/dashboard"));

    // Should show the dataset in followed list
    await expect(page.getByTestId("dashboard-dataset-count")).toBeVisible();
    await expect(page.getByTestId("dashboard-dataset-count")).toContainText(
      "1/10"
    );
  });

  test("should handle multiple saved datasets", async ({ page }) => {
    // Create multiple test datasets with different templates
    const prisma = new PrismaClient();

    const templates = await prisma.template.findMany({ take: 3 });
    expect(templates).toHaveLength(3);

    await prisma.$disconnect();

    const { areaId } = await seedSavedDataset(testUser!.id, {
      templateId: templates[0].id,
    });
    for (const template of templates.slice(1)) {
      await seedSavedDataset(testUser!.id, { templateId: template.id, areaId });
    }

    await page.goto(getLocalizedPath("/dashboard"));

    // Should show multiple datasets
    await expect(page.getByTestId("dashboard-dataset-count")).toBeVisible();
    await expect(page.getByTestId("dashboard-dataset-count")).toContainText(
      "3/10"
    );

    // Should show multiple dataset cards
    const datasetCards = page
      .getByTestId("saved-datasets-grid")
      .locator("div");
    const cardCount = await datasetCards.count();
    expect(cardCount).toBeGreaterThan(0);
  });
});
