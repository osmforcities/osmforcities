import { test, expect } from "./test-setup";
import { PrismaClient } from "@prisma/client";
import { createTestUser, cleanupTestUser } from "./utils/auth";

// The mock Nominatim answers any search term with this Area, and no spec creates a dataset in it
const AREA_ID = 54321;
const AREA_PATH = `/en/area/${AREA_ID}`;
const TOPIC_PATH = `${AREA_PATH}/topics/mobility`;
const DATASET_PATH = `${AREA_PATH}/dataset/bicycle-parking`;
const SIGN_IN_HEADING = { name: "Sign in to load this area" };
const AREA_HEADING = { level: 1, name: "São Paulo" };

test.describe.serial("Area details for signed-out visitors", () => {
  test.beforeEach(async () => {
    const prisma = new PrismaClient();
    await prisma.area.deleteMany({ where: { id: AREA_ID } });
    await prisma.$disconnect();
  });

  test("an Area with nothing stored asks to sign in, and signing in returns to the page", async ({
    page,
  }) => {
    const prisma = new PrismaClient();
    const user = await createTestUser(prisma);

    try {
      for (const path of [AREA_PATH, DATASET_PATH, TOPIC_PATH]) {
        await page.goto(path);
        await expect(page.getByRole("heading", SIGN_IN_HEADING)).toBeVisible();
        await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
          "content",
          /noindex/
        );
      }
      expect(await prisma.area.count({ where: { id: AREA_ID } })).toBe(0);

      await page.getByRole("link", { name: "Continue with email" }).click();
      await expect(page).toHaveURL(/\/en\/enter\?returnTo=/);

      await page.getByPlaceholder("Email").fill(user.email);
      const sent = page.waitForResponse("**/api/auth/send-magic-link");
      await page.getByRole("button", { name: "Continue" }).click();
      expect(JSON.parse((await sent).request().postData()!)).toMatchObject({
        returnTo: TOPIC_PATH,
      });
      await expect(page.getByText("Check your email")).toBeVisible();

      // Email is off in e2e: rebuild the link the send route mails
      const { token } = await prisma.verificationToken.findFirstOrThrow({
        where: { identifier: user.email },
      });
      const link = new URLSearchParams({ token, returnTo: TOPIC_PATH });
      await page.goto(`/api/auth/verify?${link}`);

      await expect(page).toHaveURL(new RegExp(`${TOPIC_PATH}$`));
      await expect(page.getByRole("heading", AREA_HEADING)).toBeVisible();
    } finally {
      await prisma.$disconnect();
      await cleanupTestUser(user.id);
    }
  });

  test("an Area a search returned opens without signing in", async ({ page }) => {
    // A term no other spec used, so the answer is not served from the search cache
    const term = `sao paulo ${Date.now()}`;
    const search = await page.request.get(
      `/api/areas/search?lang=en&q=${encodeURIComponent(term)}`
    );
    expect(search.ok()).toBe(true);

    await page.goto(TOPIC_PATH);
    await expect(page.getByRole("heading", AREA_HEADING)).toBeVisible();
    await expect(page.getByRole("heading", SIGN_IN_HEADING)).toBeHidden();
    await expect(page.locator("[data-testid='dataset-cards']")).toBeVisible();

    await page.goto(DATASET_PATH);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", SIGN_IN_HEADING)).toBeHidden();

    const prisma = new PrismaClient();
    try {
      expect(await prisma.dataset.count({ where: { areaId: AREA_ID } })).toBe(0);
    } finally {
      await prisma.$disconnect();
    }
  });
});
