import type { Page } from "@playwright/test";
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
  countingWaitPage,
  mockTilerControl,
  openMappedDataset,
} from "../utils/tiler";
import { HUMAN_CHECK_FAILS_SITE_KEY } from "../utils/human-check";
import { DAY_MS, HOUR_MS } from "../../src/lib/time";

// The :3100 server runs with PUBLIC_DATASETS on; featured-datasets.spec covers it off
const TEMPLATE_ID = "atms";
const MISSING_TEMPLATE_ID = "playgrounds";
const OVER_BUDGET_TEMPLATE_ID = "drinking-water";
const BUDGET_FILLER_TEMPLATE_ID = "post-boxes";
const UNSTORED_AREA = 9_999_901;
const FAILED_TEMPLATE_ID = "public-toilets";
const UNVERIFIED_TEMPLATE_ID = "bicycle-parking";
const HUMAN_CHECK_SCRIPT = "script[src*='challenges.cloudflare.com']";
const UPSELL_HEADING = { name: "Sign in to see the map" };
const DATASET_VIEW = "[data-testid='dataset-sidebar-default']";

const trackCreateRequests = (page: Page) => {
  const createRequests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/datasets")) {
      createRequests.push(request.url());
    }
  });
  return createRequests;
};

// Turnstile refuses to load when window.turnstile is already defined, so a setter cannot catch it
const failHumanCheckInBrowser = (page: Page) =>
  page.addInitScript((failingSiteKey) => {
    document.addEventListener(
      "load",
      (event) => {
        const turnstile = window.turnstile;
        if (!(event.target instanceof HTMLScriptElement) || !turnstile) return;
        const render = turnstile.render.bind(turnstile);
        turnstile.render = (container, options) =>
          render(container, { ...options, sitekey: failingSiteKey });
      },
      true
    );
  }, HUMAN_CHECK_FAILS_SITE_KEY);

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
    await expect(page.getByRole("heading", UPSELL_HEADING)).toBeHidden();
    await expect(page.locator(HUMAN_CHECK_SCRIPT)).toHaveCount(0);
  });

  // Every earlier creation counts against the budget of one
  const ageEarlierCreations = async () => {
    const anHourAgo = new Date(Date.now() - HOUR_MS);
    await prisma.dataset.updateMany({
      where: { createdAt: { gte: anHourAgo } },
      data: { createdAt: new Date(anHourAgo.getTime() - HOUR_MS) },
    });
  };

  test("a dataset that does not exist shows the wait page, then the map without a reload", async ({
    page,
  }) => {
    await ageEarlierCreations();
    const where = { areaId: AMSTERDAM, templateId: MISSING_TEMPLATE_ID };

    const html = await (
      await page.request.get(`/en/area/${AMSTERDAM}/dataset/${MISSING_TEMPLATE_ID}`)
    ).text();
    expect(html).toContain('data-testid="dataset-counting-page"');
    expect(html).toContain("Playgrounds in Amsterdam");
    expect(html).toMatch(/<noscript>[\s\S]*Sign in to see the map[\s\S]*<\/noscript>/);
    expect(await prisma.dataset.count({ where })).toBe(0);

    const createRequests = trackCreateRequests(page);
    await page.goto(`/en/area/${AMSTERDAM}/dataset/${MISSING_TEMPLATE_ID}`);
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));
    await expect(countingWaitPage(page)).toBeVisible();
    await expect(page.locator(HUMAN_CHECK_SCRIPT)).toHaveCount(1);

    let jobId: string | null = null;
    await expect
      .poll(async () => {
        const row = await prisma.dataset.findFirst({
          where: { ...where, tilesState: "pending" },
          select: { tilesJobId: true },
        });
        jobId = row?.tilesJobId ?? null;
        return jobId;
      })
      .toBeTruthy();
    expect((await mockTilerControl(page, { jobId, state: "done" })).ok()).toBe(true);

    await expect(page.locator(DATASET_VIEW)).toBeVisible();
    expect(await page.evaluate(() => "notReloaded" in window)).toBe(true);
    await expect(page.getByRole("heading", UPSELL_HEADING)).toBeHidden();
    expect(createRequests).toHaveLength(1);
  });

  test("with a failing human check, a dataset that does not exist shows the sign-in page and is not created", async ({
    page,
  }) => {
    await ageEarlierCreations();
    await failHumanCheckInBrowser(page);
    const createRequests = trackCreateRequests(page);

    await page.goto(`/en/area/${AMSTERDAM}/dataset/${UNVERIFIED_TEMPLATE_ID}`);

    await expect(page.getByRole("heading", UPSELL_HEADING)).toBeVisible();
    expect(createRequests).toEqual([]);
    expect(
      await prisma.dataset.count({ where: { areaId: AMSTERDAM, templateId: UNVERIFIED_TEMPLATE_ID } })
    ).toBe(0);
  });

  test("a dataset in an Area that is not stored shows the Area sign-in page and sends no create request", async ({
    page,
  }) => {
    const createRequests = trackCreateRequests(page);

    await page.goto(`/en/area/${UNSTORED_AREA}/dataset/${MISSING_TEMPLATE_ID}`);

    await expect(page.getByRole("heading", { name: "Sign in to see this area" })).toBeVisible();
    expect(createRequests).toEqual([]);
    expect(await prisma.dataset.count({ where: { areaId: UNSTORED_AREA } })).toBe(0);
  });

  test("with the creation budget used up, a dataset that does not exist shows the sign-in page and is not created", async ({
    page,
  }) => {
    const filler = await prisma.dataset.create({
      data: { areaId: AMSTERDAM, templateId: BUDGET_FILLER_TEMPLATE_ID, cityName: "Amsterdam" },
    });

    try {
      await page.goto(`/en/area/${AMSTERDAM}/dataset/${OVER_BUDGET_TEMPLATE_ID}`);

      await expect(page.getByRole("heading", UPSELL_HEADING)).toBeVisible();
      expect(
        await prisma.dataset.count({
          where: { areaId: AMSTERDAM, templateId: OVER_BUDGET_TEMPLATE_ID },
        })
      ).toBe(0);
    } finally {
      await prisma.dataset.delete({ where: { id: filler.id } });
    }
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
