import { test, expect } from "./test-setup";
import { PrismaClient } from "@prisma/client";

// No spec stores this Area, so its Dataset page asks signed-out visitors to sign in
const AREA_ID = 54321;
const DATASET_PATH = `/pt-BR/area/${AREA_ID}/dataset/bicycle-parking`;

test("a new user signing in from a pt-BR page is created in pt-BR and returns to that page", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const email = `new-${Date.now()}@example.com`;

  try {
    await prisma.area.deleteMany({ where: { id: AREA_ID } });

    await page.goto(DATASET_PATH);
    await page.getByRole("link", { name: "Continuar com email" }).click();
    await expect(page).toHaveURL(/\/pt-BR\/enter\?returnTo=/);

    await page.getByPlaceholder("Email").fill(email);
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText("Verifique seu email")).toBeVisible();

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.language).toBe("pt-BR");

    // Email is off in e2e: rebuild the link the send route mails
    const { token } = await prisma.verificationToken.findFirstOrThrow({
      where: { identifier: email },
    });
    const link = new URLSearchParams({ token, returnTo: DATASET_PATH });
    await page.goto(`/api/auth/verify?${link}`);

    await expect(page).toHaveURL(new RegExp(`${DATASET_PATH}$`));
  } finally {
    await prisma.verificationToken.deleteMany({ where: { identifier: email } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
});
