import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createTranslator } from "next-intl";
import { resolveTemplate } from "@/lib/template-resolver";
import { getAreaDetails } from "@/lib/area-details";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import type { Area } from "@/types/area";
import { generateMetadata } from "../page";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
const findDataset = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ prisma: { dataset: { findFirst: findDataset } } }));
vi.mock("@/lib/template-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/template-resolver")>()),
  resolveTemplate: vi.fn(),
}));
vi.mock("@/lib/area-details", () => ({ getAreaDetails: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "pt-BR",
  getTranslations:
    async () =>
    (
      key: string,
      v: { dataset?: string; template?: string; area: string; parent?: string; description?: string }
    ) =>
      key === "areaWithParent"
        ? `${v.area}, ${v.parent}`
        : key === "metaDescription"
        ? `Mapa de ${v.dataset} em ${v.area}. ${v.description}`
        : key === "dataset.title"
          ? `${v.template} em ${v.area} - OSM for Cities`
          : `${v.dataset} em ${v.area}`,
}));

const lisbon = { name: "Lisboa", names: { en: "Lisbon", pt: "Lisboa" } } as unknown as Area;
const rio = { name: "Rio de Janeiro", state: "Rio de Janeiro", country: "Brasil" };
const pharmacies = {
  name: "Pharmacies",
  isActive: true,
  description: "Shops where pharmacists sell medicines",
  translations: [{ locale: "pt-BR", name: "Farmácias", description: "Lojas que vendem medicamentos" }],
};

function metadataFor(templateId = "pharmacies", areaId = "5400890") {
  return generateMetadata({ params: Promise.resolve({ areaId, templateId }) });
}

describe("dataset page metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAreaDetails).mockResolvedValue(lisbon);
    vi.mocked(resolveTemplate).mockResolvedValue(pharmacies as never);
    findDataset.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("names the template and area in the locale, for the tab and the link preview", async () => {
    expect(await metadataFor()).toMatchObject({
      title: "Farmácias em Lisboa - OSM for Cities",
      description: "Mapa de Farmácias em Lisboa. Lojas que vendem medicamentos",
      alternates: { canonical: expect.stringMatching(/\/pt-BR\/area\/5400890\/dataset\/pharmacies$/) },
      openGraph: {
        title: "Farmácias em Lisboa - OSM for Cities",
        description: "Mapa de Farmácias em Lisboa. Lojas que vendem medicamentos",
      },
    });
  });

  it("names a same-name city and state with their parents in the title only", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue({ ...rio, addresstype: "city" } as Area);
    const city = await metadataFor("pharmacies", "2697338");
    vi.mocked(getAreaDetails).mockResolvedValue({ ...rio, addresstype: "state" } as Area);
    const state = await metadataFor("pharmacies", "57963");

    expect(city).toMatchObject({
      title: "Farmácias em Rio de Janeiro, Rio de Janeiro - OSM for Cities",
      description: expect.stringMatching(/^Mapa de Farmácias em Rio de Janeiro\. /),
      openGraph: { title: "Farmácias em Rio de Janeiro, Rio de Janeiro - OSM for Cities" },
    });
    expect(state.title).toBe("Farmácias em Rio de Janeiro, Brasil - OSM for Cities");
  });

  it("still names the template and area when the template has no description", async () => {
    vi.mocked(resolveTemplate).mockResolvedValue({ ...pharmacies, description: null, translations: [] } as never);
    expect((await metadataFor()).description).toBe("Mapa de Pharmacies em Lisboa.");
  });

  it("leaves out a description that only repeats the template name", async () => {
    vi.mocked(resolveTemplate).mockResolvedValue({ ...pharmacies, description: "Pharmacies", translations: [] } as never);
    expect((await metadataFor()).description).toBe("Mapa de Pharmacies em Lisboa.");
  });

  it("with public datasets on, keeps a Dataset the noindex rule flags out of search indexes", async () => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    findDataset.mockResolvedValue({
      isFeatured: false,
      tilesState: "done",
      tilesServedJobId: "ds-1-3",
      tilesError: null,
      dataCount: 0,
      consecutiveFailures: 0,
    });
    expect((await metadataFor()).robots).toMatchObject({ index: false });
  });

  describe("the link to the JSON stats", () => {
    const publicRow = {
      id: "ds-1",
      isFeatured: false,
      lastChecked: new Date("2026-12-30T06:00:00.000Z"),
      tilesState: "done",
      tilesServedJobId: "ds-1-3",
      tilesError: null,
      dataCount: 12,
      consecutiveFailures: 0,
    };

    it("joins the canonical and hreflang alternates of a public Dataset", async () => {
      vi.stubEnv("PUBLIC_DATASETS", "true");
      const { alternates: without } = await metadataFor();
      findDataset.mockResolvedValue(publicRow);
      const { alternates } = await metadataFor();

      expect(alternates).toEqual({
        ...without,
        types: { "application/json": expect.stringMatching(/^https?:\/\/[^/]+\/api\/datasets\/ds-1\/stats$/) },
      });
      expect(Object.keys(alternates?.languages ?? {})).toEqual([...AVAILABLE_LOCALES, "x-default"]);
    });

    it.each([
      ["missing", "true", null],
      ["private", "false", publicRow],
      ["never updated", "true", { ...publicRow, lastChecked: null }],
      ["on its first bake", "true", { ...publicRow, tilesState: "pending", tilesServedJobId: null }],
    ])("is absent for a Dataset that is %s", async (_, flag, row) => {
      vi.stubEnv("PUBLIC_DATASETS", flag);
      vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
      findDataset.mockResolvedValue(row);
      expect((await metadataFor()).alternates).not.toHaveProperty("types");
    });
  });

  it("keeps a page whose Area has no stored details out of search indexes", async () => {
    vi.mocked(getAreaDetails).mockResolvedValue(null);
    expect(await metadataFor()).toEqual({ robots: { index: false } });
  });

  it("leaves the layout defaults for an unknown template or an invalid area id", async () => {
    expect(await metadataFor("pharmacies", "-1")).toEqual({});
    expect(getAreaDetails).not.toHaveBeenCalled();

    vi.mocked(resolveTemplate).mockResolvedValue({ ...pharmacies, isActive: false } as never);
    expect(await metadataFor()).toEqual({});

    vi.mocked(resolveTemplate).mockResolvedValue({ ...pharmacies, deprecatesAt: new Date() } as never);
    expect(await metadataFor()).toEqual({});

    vi.mocked(resolveTemplate).mockResolvedValue(null);
    expect(await metadataFor("not-a-template")).toEqual({});

    vi.mocked(resolveTemplate).mockRejectedValue(new Error("db down"));
    expect(await metadataFor()).toEqual({});
  });
});

describe("dataset page meta description message", () => {
  it.each(AVAILABLE_LOCALES)("names the dataset and the area, template description last, in %s", (locale) => {
    const t = createTranslator({
      locale,
      messages: JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")),
      namespace: "DatasetPage",
    });
    const names = { dataset: "Bakeries", area: "Lisbon" };

    const described = t("metaDescription", { ...names, description: "Shops that bake bread" });
    expect(described).toContain("Bakeries");
    expect(described).toContain("Lisbon");
    expect(described).toContain("OpenStreetMap");
    expect(described.endsWith("Shops that bake bread")).toBe(true);

    const undescribed = t("metaDescription", { ...names, description: "" });
    expect(undescribed).toContain("Bakeries");
    expect(undescribed).toContain("Lisbon");
  });
});
