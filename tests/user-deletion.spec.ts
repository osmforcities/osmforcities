import { test, expect } from "./test-setup";
import { PrismaClient } from "@prisma/client";
import { cleanupTestUser, createTestUser, TestUser } from "./utils/auth";

const AREA_ID = 959801;
const TEMPLATE_ID = "bicycle-parking";

test.describe("Deleting a user", () => {
  const prisma = new PrismaClient();
  let creator: TestUser;
  let saver: TestUser;
  let datasetId: string;

  test.beforeEach(async () => {
    creator = await createTestUser(prisma);
    saver = await createTestUser(prisma);
    await prisma.area.create({ data: { id: AREA_ID, name: "Deletion City" } });
    ({ id: datasetId } = await prisma.dataset.create({
      data: {
        templateId: TEMPLATE_ID,
        areaId: AREA_ID,
        cityName: "Deletion City",
        userId: creator.id,
      },
    }));
    await prisma.datasetSave.create({
      data: { userId: saver.id, datasetId },
    });
  });

  test.afterEach(async () => {
    await prisma.user.deleteMany({ where: { id: creator.id } });
    await cleanupTestUser(saver.id);
    await prisma.area.deleteMany({ where: { id: AREA_ID } });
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
