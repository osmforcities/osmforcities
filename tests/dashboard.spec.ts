import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import {
  cleanupTestUser,
  cleanupTestAreas,
  seedSavedDataset,
  signInAsNewTestUser,
  type TestUser,
} from "./utils/auth";
import { getLocalizedPath } from "./config";

test.describe("User Dashboard", () => {
  let testUser: TestUser | undefined;

  test.beforeEach(async ({ page }) => {
    testUser = await signInAsNewTestUser(page);
  });

  test.afterEach(async () => {
    if (testUser) await cleanupTestUser(testUser.id);
    testUser = undefined;
    await cleanupTestAreas();
  });

  test("should display welcome message and user name", async ({ page }) => {
    await page.goto(getLocalizedPath("/dashboard"));

    // Check for welcome message
    await expect(page.getByTestId("dashboard-welcome-message")).toBeVisible();

    // Check for subtitle
    await expect(
      page.getByText(/Manage your datasets and explore the platform/)
    ).toBeVisible();
  });

  test("should show empty state when no datasets are followed", async ({
    page,
  }) => {
    // Fresh test user has no saved datasets
    await page.goto(getLocalizedPath("/dashboard"));

    await expect(page.getByTestId("dashboard-empty-state")).toBeVisible();
    await expect(
      page.getByTestId("dashboard-empty-state-title")
    ).toBeVisible();
    await expect(
      page.getByTestId("dashboard-empty-state-description")
    ).toBeVisible();
  });

  test("should have consistent layout with area page", async ({ page }) => {
    await page.goto(getLocalizedPath("/dashboard"));

    // Check for main layout structure
    await expect(page.locator(".min-h-screen.bg-white")).toBeVisible();
    await expect(page.locator(".max-w-6xl.mx-auto")).toBeVisible();

    // Check for header card
    await expect(
      page
        .locator(".bg-white.rounded-xl.border.border-gray-200.shadow-sm")
        .first()
    ).toBeVisible();

    // Check for datasets section card
    const cards = page.locator(
      ".bg-white.rounded-xl.border.border-gray-200.shadow-sm"
    );
    await expect(cards).toHaveCount(2); // Header card + datasets section card
  });

  test("should show correct status badges for active/inactive datasets", async ({
    page,
  }) => {
    const prisma = new PrismaClient();
    const templates = await prisma.template.findMany({ take: 2 });
    expect(templates).toHaveLength(2);
    const [activeTemplate, inactiveTemplate] = templates;
    await prisma.$disconnect();

    const { areaId } = await seedSavedDataset(testUser!.id, {
      templateId: activeTemplate.id,
      isActive: true,
    });
    await seedSavedDataset(testUser!.id, {
      templateId: inactiveTemplate.id,
      isActive: false,
      areaId,
    });

    await page.goto(getLocalizedPath("/dashboard"));

    await expect(page.getByText("Active", { exact: true })).toHaveClass(
      /bg-green-100/
    );
    await expect(page.getByText("Inactive", { exact: true })).toHaveClass(
      /bg-gray-100/
    );
  });

  test("does not send dataset geojson or stats to the browser", async ({
    page,
  }) => {
    const marker = "geojson-stats-marker";
    const dataset = await seedSavedDataset(testUser!.id, {
      geojson: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: marker },
            geometry: { type: "Point", coordinates: [-74, 40.7] },
          },
        ],
      },
      stats: { note: marker },
    });

    const response = await page.request.get(getLocalizedPath("/dashboard"));
    const html = await response.text();

    expect(html).toContain(`/dataset/${dataset.templateId}`);
    expect(html).not.toContain(marker);
  });

  // Dataset-count pluralization requires a seeded dataset and is covered by
  // dashboard-workflows.spec.ts. Removed the duplicate empty-state test that
  // was left here under the pluralization name.
});
