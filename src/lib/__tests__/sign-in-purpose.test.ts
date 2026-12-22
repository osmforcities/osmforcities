import { describe, it, expect, vi, beforeEach } from "vitest";

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ createLogger: () => log }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: {
    area: { findUnique: vi.fn() },
    template: { findUnique: vi.fn() },
  },
}));

import { prisma } from "@/lib/db";
import { signInPurpose } from "@/lib/sign-in-purpose";

const findArea = vi.mocked(prisma.area.findUnique);
const findTemplate = vi.mocked(prisma.template.findUnique);

const AMSTERDAM = {
  name: "Amsterdam",
  names: { default: "Amsterdam", ar: "أمستردام" },
  details: null,
};
const BICYCLE_PARKING = {
  name: "Bicycle parking",
  isActive: true,
  translations: [{ locale: "pt-BR", name: "Estacionamento de bicicletas", description: null }],
};
const DATASET_PATH = "/en/area/271110/dataset/bicycle-parking";

beforeEach(() => {
  vi.resetAllMocks();
  findArea.mockResolvedValue(AMSTERDAM as never);
  findTemplate.mockResolvedValue(BICYCLE_PARKING as never);
});

describe("signInPurpose", () => {
  it.each(["follow", "download"] as const)(
    "names the Dataset and the %s action from a Dataset page",
    async (intent) => {
      await expect(signInPurpose(DATASET_PATH, intent, "en")).resolves.toEqual({
        intent,
        dataset: "Bicycle parking",
        area: "Amsterdam",
      });
      expect(findArea).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 271110 } }));
      expect(findTemplate).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "bicycle-parking" } })
      );
    }
  );

  it("reads a ten-digit Area id within 32 bits", async () => {
    await expect(
      signInPurpose("/en/area/2147483647/dataset/bicycle-parking", "follow", "en")
    ).resolves.toMatchObject({ area: "Amsterdam" });
    expect(findArea).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2147483647 } }));
  });

  it("reads both names in the page locale", async () => {
    await expect(
      signInPurpose("/pt-BR/area/271110/dataset/bicycle-parking", "follow", "ar")
    ).resolves.toEqual({
      intent: "follow",
      dataset: "Bicycle parking",
      area: "أمستردام",
    });
    await expect(signInPurpose(DATASET_PATH, "follow", "pt-BR")).resolves.toMatchObject({
      dataset: "Estacionamento de bicicletas",
    });
  });

  it("prefers the stored details the Dataset page reads, in the page locale", async () => {
    const lookup = { id: 271110, name: "Amsterdam (lookup)", names: {} };
    findArea.mockResolvedValue({
      ...AMSTERDAM,
      details: {
        newestLookup: lookup,
        localized: { fr: { name: "Amsterdam (fr)", storedAt: "2026-01-01T00:00:00Z" } },
      },
    } as never);
    await expect(signInPurpose(DATASET_PATH, "follow", "fr")).resolves.toMatchObject({
      area: "Amsterdam (fr)",
    });
    await expect(signInPurpose(DATASET_PATH, "follow", "de")).resolves.toMatchObject({
      area: "Amsterdam (lookup)",
    });
  });

  it.each([
    ["no action", DATASET_PATH, undefined],
    ["an action from an Area page", "/en/area/271110", "follow"],
    ["an action from a topic page", "/en/area/271110/topics/mobility", "follow"],
    ["an unknown action", DATASET_PATH, "delete"],
    ["an action passed twice", DATASET_PATH, ["follow", "follow"]],
    ["no returnTo", undefined, "follow"],
    ["a returnTo outside the Area pages", "/en/dashboard", undefined],
    ["a returnTo to another site", "//evil.example/en/area/271110", undefined],
    ["an Area id too long to be one", "/en/area/99999999999/dataset/bicycle-parking", "follow"],
    ["an Area id above 32 bits", "/en/area/2147483648/dataset/bicycle-parking", "follow"],
    ["a malformed template id", "/en/area/271110/dataset/Bicycle%20parking", "follow"],
  ])("is generic for %s", async (_, returnTo, intent) => {
    await expect(signInPurpose(returnTo, intent, "en")).resolves.toBeNull();
    expect(findArea).not.toHaveBeenCalled();
  });

  it("is generic when the Area does not exist", async () => {
    findArea.mockResolvedValue(null);
    await expect(signInPurpose(DATASET_PATH, "follow", "en")).resolves.toBeNull();
  });

  it("is generic when the template does not exist or is retired", async () => {
    findTemplate.mockResolvedValue(null);
    await expect(signInPurpose(DATASET_PATH, "download", "en")).resolves.toBeNull();
    findTemplate.mockResolvedValue({ ...BICYCLE_PARKING, isActive: false } as never);
    await expect(signInPurpose(DATASET_PATH, "download", "en")).resolves.toBeNull();
  });

  it("is generic when the template is deprecated, as its Dataset page is gone", async () => {
    findTemplate.mockResolvedValue({ ...BICYCLE_PARKING, deprecatesAt: new Date() } as never);
    await expect(signInPurpose(DATASET_PATH, "follow", "en")).resolves.toBeNull();
  });

  it("is generic when the database lookup fails, so the sign-in form still shows", async () => {
    const error = new Error("connection refused");
    findArea.mockRejectedValue(error);
    await expect(signInPurpose(DATASET_PATH, "follow", "en")).resolves.toBeNull();
    expect(log.error).toHaveBeenCalledWith("Sign-in heading lookup failed", {
      areaId: 271110,
      templateId: "bicycle-parking",
      error,
    });
  });
});
