import { test, expect } from "./test-setup";
import { PrismaClient } from "@prisma/client";
import {
  createAdminTestUser,
  createTestUser,
  setupAuthenticationWithLogin,
  cleanupTestUser,
  TestUser,
} from "./utils/auth";
import { countingWaitPage, openMappedDataset } from "./utils/tiler";

/**
 * Featured dataset flow: featured datasets are public, everything else
 * sends logged-out visitors to the upsell page.
 */

// Amsterdam; the mock Overpass route returns features for any query, so
// datasets created here have dataCount > 0 and show up in the hero.
const AREA_ID = 271110;
const FEATURED_TEMPLATE_ID = "bicycle-parking";
const FEATURED_PATH = `/en/area/${AREA_ID}/dataset/${FEATURED_TEMPLATE_ID}`;
const NON_FEATURED_PATH = `/en/area/${AREA_ID}/dataset/drinking-water`;
const UPSELL_HEADING = { name: "Sign in to see the map" };
const DATASET_VIEW = "[data-testid='dataset-sidebar-default']";

test.describe.serial("Featured datasets", () => {
  let admin: TestUser;

  test.beforeAll(async ({ browser }) => {
    const prisma = new PrismaClient();
    admin = await createAdminTestUser(prisma);

    // Seed through the app: visiting creates the dataset, the admin save keeps
    // it out of other specs' cleanupTestUser, the toggle busts the hero cache.
    // Being the only featured dataset makes the hero's random pick deterministic.
    const page = await browser.newPage();
    await setupAuthenticationWithLogin(page, admin);
    await openMappedDataset(page, AREA_ID, FEATURED_TEMPLATE_ID);
    await expect(page.locator(DATASET_VIEW)).toBeVisible();

    const { id } = await prisma.dataset.findFirstOrThrow({
      where: { areaId: AREA_ID, templateId: FEATURED_TEMPLATE_ID },
      select: { id: true },
    });
    await prisma.$disconnect();

    expect((await page.request.post(`/api/datasets/${id}/save`)).ok()).toBe(true);
    const toggle = await page.request.put(`/api/datasets/${id}/feature`);
    expect(toggle.ok()).toBe(true);
    expect(await toggle.json()).toMatchObject({ isFeatured: true });
    await page.close();
  });

  // Dropping the admin's save leaves the featured dataset unsaved, so
  // cleanupTestUser deletes it along with the user.
  test.afterAll(async () => {
    if (admin) await cleanupTestUser(admin.id);
  });

  test("homepage hero links to the featured dataset (logged out)", async ({ page }) => {
    const archive = page.waitForResponse((response) =>
      response.url().includes("/api/tiles/")
    );
    await page.goto("/en");
    expect((await archive).ok()).toBe(true);
    await expect(
      page.locator(`a[aria-hidden="true"][href$="${FEATURED_PATH}"]`)
    ).toHaveAttribute("draggable", "false");
    await page.getByRole("link", { name: /— View dataset$/ }).click();

    await expect(page).toHaveURL(new RegExp(`${FEATURED_PATH}$`));
    await expect(page.locator(DATASET_VIEW)).toBeVisible();
    await expect(page.getByRole("heading", UPSELL_HEADING)).toBeHidden();
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("featured dataset page is readable and describes the dataset", async ({ page }) => {
      const callsBefore = await (await page.request.get("/api/mock-tiler/control")).json();
      await page.goto(FEATURED_PATH);

      const view = page.locator(DATASET_VIEW);
      await expect(view.getByRole("heading", { name: /^Bicycle parking in / })).toBeVisible();
      await expect(view.getByTestId("dataset-template-description")).toBeVisible();
      await expect(view.locator("data[value]")).toHaveAttribute("value", /^[1-9]\d*$/);
      await expect(view.locator("time[datetime]")).toHaveCount(2);
      await expect(view.getByText("Most used tags")).toBeVisible();

      const blocks = await page
        .locator('script[type="application/ld+json"]')
        .allTextContents();
      const datasets = blocks
        .map((text) => JSON.parse(text))
        .filter((block) => block["@type"] === "Dataset");
      expect(datasets).toHaveLength(1);
      const count = Number(await view.locator("data[value]").getAttribute("value"));
      expect(datasets[0]).toMatchObject({
        name: expect.stringMatching(/^Bicycle parking in /),
        description: await page.locator('meta[name="description"]').getAttribute("content"),
        url: expect.stringMatching(new RegExp(`${FEATURED_PATH}$`)),
        inLanguage: "en",
        license: "https://opendatacommons.org/licenses/odbl/1-0/",
        creator: { name: "OpenStreetMap contributors" },
        isBasedOn: { "@type": "CreativeWork", name: "OpenStreetMap" },
        spatialCoverage: {
          "@type": "Place",
          name: expect.any(String),
          geo: { box: expect.stringMatching(/^(-?[\d.]+ ){3}-?[\d.]+$/) },
        },
        dateModified: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        size: { value: count },
      });

      expect(await (await page.request.get("/api/mock-tiler/control")).json()).toEqual(
        callsBefore
      );
    });
  });

  test("non-featured dataset shows the upsell (logged out)", async ({ page }) => {
    await page.goto(NON_FEATURED_PATH);

    await expect(
      page.getByRole("heading", { level: 1, name: "Drinking water in Amsterdam" })
    ).toBeVisible();
    await expect(page.getByTestId("dataset-template-description")).toBeVisible();
    await expect(page.getByRole("heading", UPSELL_HEADING)).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /Drinking water in Amsterdam/
    );
  });

  test("existing dataset that is not featured shows the upsell (logged out)", async ({ page }) => {
    const prisma = new PrismaClient();
    const existing = await prisma.dataset.create({
      data: { areaId: AREA_ID, templateId: "banks", cityName: "Amsterdam", dataCount: 12 },
    });

    try {
      await page.goto(`/en/area/${AREA_ID}/dataset/banks`);

      await expect(page.getByRole("heading", UPSELL_HEADING)).toBeVisible();
      await expect(page.locator(DATASET_VIEW)).toBeHidden();
    } finally {
      await prisma.dataset.delete({ where: { id: existing.id } });
      await prisma.$disconnect();
    }
  });

  test("magic-link sign-in from the upsell card returns to the dataset", async ({ page }) => {
    const prisma = new PrismaClient();
    const user = await createTestUser(prisma);

    try {
      await page.goto(NON_FEATURED_PATH);
      await expect(page.getByRole("heading", UPSELL_HEADING)).toBeVisible();

      await page.getByPlaceholder("Email").fill(user.email);
      const sent = page.waitForResponse("**/api/auth/send-magic-link");
      await page.getByRole("button", { name: "Continue" }).click();
      expect(JSON.parse((await sent).request().postData()!)).toMatchObject({
        returnTo: NON_FEATURED_PATH,
      });
      await expect(page.getByText("Check your email")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${NON_FEATURED_PATH}$`));

      // Email is off in e2e: rebuild the link the send route mails
      const { token } = await prisma.verificationToken.findFirstOrThrow({
        where: { identifier: user.email },
      });
      const link = new URLSearchParams({ token, returnTo: NON_FEATURED_PATH });
      await page.goto(`/api/auth/verify?${link}`);

      await expect(page).toHaveURL(new RegExp(`${NON_FEATURED_PATH}$`));
      // The visit creates the dataset, so its first bake is still on its way
      await expect(
        countingWaitPage(page).or(page.getByTestId("dataset-baking-page"))
      ).toBeVisible();
      await expect(
        page.locator('script[type="application/ld+json"]', { hasText: '"@type":"Dataset"' })
      ).toHaveCount(0);
    } finally {
      await prisma.$disconnect();
      await cleanupTestUser(user.id);
    }
  });

  test("Follow on a featured dataset leads to sign-in and back (logged out)", async ({ page }) => {
    const prisma = new PrismaClient();
    const user = await createTestUser(prisma);

    try {
      await page.goto(FEATURED_PATH);
      await page.getByRole("link", { name: "Follow dataset by email" }).click();
      await expect(page).toHaveURL(/\/en\/enter\?.*\bintent=follow\b/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Sign in to follow Bicycle parking in Amsterdam" })
      ).toBeVisible();

      await page.getByPlaceholder("Email").fill(user.email);
      const sent = page.waitForResponse("**/api/auth/send-magic-link");
      await page.getByRole("button", { name: "Continue" }).click();
      expect(JSON.parse((await sent).request().postData()!)).toMatchObject({
        returnTo: FEATURED_PATH,
      });
      await expect(page.getByText("Check your email")).toBeVisible();

      const { token } = await prisma.verificationToken.findFirstOrThrow({
        where: { identifier: user.email },
      });
      const link = new URLSearchParams({ token, returnTo: FEATURED_PATH });
      await page.goto(`/api/auth/verify?${link}`);

      await expect(page).toHaveURL(new RegExp(`${FEATURED_PATH}$`));
      await expect(
        page.getByRole("button", { name: "Follow dataset by email" })
      ).toBeEnabled();
      await expect(page.getByRole("button", { name: "Download Data" })).toBeVisible();
    } finally {
      await prisma.$disconnect();
      await cleanupTestUser(user.id);
    }
  });

  test("non-featured dataset is fully accessible (logged in)", async ({ page }) => {
    const prisma = new PrismaClient();
    const user = await createTestUser(prisma);
    await prisma.$disconnect();

    try {
      await setupAuthenticationWithLogin(page, user);
      await openMappedDataset(page, AREA_ID, "drinking-water");

      await expect(page.locator(DATASET_VIEW)).toBeVisible();
      await expect(page.getByRole("heading", UPSELL_HEADING)).toBeHidden();
    } finally {
      await cleanupTestUser(user.id);
    }
  });

  test("featured catalog lists the dataset (logged out)", async ({ page }) => {
    await page.goto("/en/explore/featured");

    await expect(page.getByRole("heading", { name: "Featured", level: 1 })).toBeVisible();
    await expect(page.locator(`a[href$='${FEATURED_PATH}']`)).toBeVisible();
  });

  test("area topic page is public and links the dataset (logged out)", async ({ page }) => {
    await page.goto(`/en/area/${AREA_ID}/topics/mobility`);

    await expect(
      page
        .locator("[data-testid='dataset-cards']")
        .locator(`a[href$='/dataset/${FEATURED_TEMPLATE_ID}']`)
    ).toBeVisible();
  });

  test("signed-out Dataset and Area pages set no cookie", async ({ request }) => {
    const prisma = new PrismaClient();
    const notFeatured = await prisma.dataset.create({
      data: { areaId: AREA_ID, templateId: "pharmacies", cityName: "Amsterdam" },
    });
    await prisma.$disconnect();

    const pages = {
      "featured Dataset": `/area/${AREA_ID}/dataset/${FEATURED_TEMPLATE_ID}`,
      "Dataset that is not featured": `/area/${AREA_ID}/dataset/${notFeatured.templateId}`,
      "Dataset that does not exist": `/area/${AREA_ID}/dataset/schools`,
      "Area page": `/area/${AREA_ID}`,
      "topic page": `/area/${AREA_ID}/topics/mobility`,
      "category page": `/area/${AREA_ID}/topics/mobility/cycling`,
    };

    for (const [name, path] of Object.entries(pages)) {
      for (const locale of ["en", "pt-BR"]) {
        const response = await request.get(`/${locale}${path}`, {
          headers: { "accept-language": "de" },
          maxRedirects: 0,
        });
        const cookies = response
          .headersArray()
          .filter((header) => header.name.toLowerCase() === "set-cookie");

        expect(response.status(), `${name} in ${locale}`).toBe(200);
        expect(cookies, `${name} in ${locale}`).toEqual([]);
      }
    }
  });
});
