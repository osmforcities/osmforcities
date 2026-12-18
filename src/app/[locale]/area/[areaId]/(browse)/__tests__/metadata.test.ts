import { describe, it, expect, vi } from "vitest";
import { getAreaDetails } from "@/lib/area-details";
import type { Area } from "@/types/area";
import { generateMetadata } from "../layout";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/area-details", () => ({ getAreaDetails: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "pt-BR",
  getTranslations: vi.fn(),
}));

function metadataFor(areaId: string) {
  return generateMetadata({ params: Promise.resolve({ areaId }) });
}

describe("Area page metadata", () => {
  it("keeps an Area with no stored details out of search indexes", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue(null);

    expect(await metadataFor("5400890")).toEqual({ robots: { index: false } });
    expect(getAreaDetails).toHaveBeenCalledWith(5400890, "pt-BR");
  });

  it("leaves an Area with details indexable", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue({ name: "Lisboa" } as Area);

    expect(await metadataFor("5400890")).toEqual({});
  });
});
