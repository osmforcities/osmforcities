import { Page } from "@playwright/test";
import { Prisma, PrismaClient } from "@prisma/client";

export interface TestUser {
  id: string;
  email: string;
  name?: string;
  isAdmin?: boolean;
  language?: string;
  reportsEnabled?: boolean;
  reportsFrequency?: "DAILY" | "WEEKLY";
}

/**
 * Creates a test user in the database
 */
export async function createTestUser(
  prisma: PrismaClient,
  userData: Partial<TestUser> = {}
): Promise<TestUser> {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(7);

  const user = await prisma.user.create({
    data: {
      email: userData.email || `test-${timestamp}-${random}@example.com`,
      name: userData.name || "Test User",
      isAdmin: userData.isAdmin || false,
      language: userData.language || "en",
      reportsEnabled: userData.reportsEnabled ?? true,
      reportsFrequency:
        (userData.reportsFrequency as "DAILY" | "WEEKLY") || "DAILY",
      emailVerified: new Date(),
    },
  });

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isAdmin: user.isAdmin,
    language: user.language,
    reportsEnabled: user.reportsEnabled,
    reportsFrequency: user.reportsFrequency,
  } as TestUser;
}

/**
 * Creates a test admin user in the database
 */
export async function createAdminTestUser(
  prisma: PrismaClient,
  userData: Partial<TestUser> = {}
): Promise<TestUser> {
  return await createTestUser(prisma, { ...userData, isAdmin: true });
}

/**
 * Cleans up test user and related data
 */
export async function cleanupTestUser(userId: string) {
  const prisma = new PrismaClient();
  try {
    // Remove all dataset saves for this user
    await prisma.datasetSave.deleteMany({ where: { userId } });

    // Remove any datasets that have no savers (test datasets)
    await prisma.dataset.deleteMany({
      where: {
        savedBy: {
          none: {},
        },
      },
    });

    await prisma.session.deleteMany({ where: { userId } });
    await prisma.verificationToken.deleteMany({
      where: { identifier: { contains: userId } },
    });
    await prisma.user.delete({ where: { id: userId } });
  } finally {
    await prisma.$disconnect();
  }
}

export async function cleanupTestAreas() {
  const prisma = new PrismaClient();
  try {
    await prisma.area.deleteMany({ where: { name: "Test City" } });
  } finally {
    await prisma.$disconnect();
  }
}

const EMPTY_GEOJSON = { type: "FeatureCollection", features: [] };

export type SeededDataset = Awaited<ReturnType<typeof seedSavedDataset>>;

export async function seedSavedDataset(
  userId: string,
  overrides: Partial<Prisma.DatasetUncheckedCreateInput> = {}
) {
  const prisma = new PrismaClient();
  try {
    const templateId =
      overrides.templateId ?? (await prisma.template.findFirstOrThrow()).id;
    const areaId =
      overrides.areaId ??
      (
        await prisma.area.create({
          data: {
            id: Math.floor(Math.random() * 1_000_000) + 900_000_000,
            name: "Test City",
            countryCode: "US",
            bounds: "40.4774,-74.2591,40.9176,-73.7004",
            geojson: EMPTY_GEOJSON,
          },
        })
      ).id;

    return await prisma.dataset.create({
      data: {
        cityName: "Test City",
        isActive: true,
        dataCount: 10,
        geojson: EMPTY_GEOJSON,
        savedBy: { create: { userId } },
        ...overrides,
        templateId,
        areaId,
      },
      include: { template: { include: { category: true } }, area: true },
    });
  } finally {
    await prisma.$disconnect();
  }
}

export async function signInAsNewTestUser(
  page: Page,
  userData: Partial<TestUser> = {}
): Promise<TestUser> {
  const prisma = new PrismaClient();
  const createdUser = await createTestUser(prisma, userData);
  await prisma.$disconnect();

  return await setupAuthenticationWithLogin(page, createdUser);
}

export async function setupAuthenticationWithLogin(
  page: Page,
  user: TestUser,
  // The user's own locale by default, or the middleware redirects to it
  landingPath = `/${user.language || "en"}`
): Promise<TestUser> {
  const response = await page.request.post("/api/auth/test-signin", {
    data: { email: user.email },
  });

  if (!response.ok()) {
    throw new Error(
      `Test sign-in failed: ${response.status()} ${response.statusText()}`
    );
  }

  await page.goto(landingPath);
  await page.waitForLoadState("domcontentloaded");

  return user;
}
