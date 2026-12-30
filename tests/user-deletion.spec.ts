import { test, expect } from "./test-setup";
import { PrismaClient } from "@prisma/client";
import {
  cleanupTestAreas,
  cleanupTestUser,
  createTestUser,
  seedSavedDataset,
  TestUser,
} from "./utils/auth";

test.describe("Deleting a user", () => {
  const prisma = new PrismaClient();
  let creator: TestUser;
  let saver: TestUser;
  let datasetId: string;

  test.beforeEach(async () => {
    creator = await createTestUser(prisma);
    saver = await createTestUser(prisma);
    ({ id: datasetId } = await seedSavedDataset(saver.id, {
      userId: creator.id,
    }));
  });

  test.afterEach(async () => {
    await prisma.user.deleteMany({ where: { id: creator.id } });
    await cleanupTestUser(saver.id);
    await cleanupTestAreas();
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("keeps the datasets they created and other users' saves", async () => {
    await prisma.user.delete({ where: { id: creator.id } });

    const dataset = await prisma.dataset.findUnique({
      where: { id: datasetId },
      select: { userId: true, savedBy: { select: { userId: true } } },
    });
    expect(dataset).toEqual({
      userId: null,
      savedBy: [{ userId: saver.id }],
    });
  });
});
