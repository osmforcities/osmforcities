// app/src/lib/__tests__/dataset-operations.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    area: {
      findUnique: vi.fn().mockResolvedValue({
        id: 1,
        name: "Test Area",
        countryCode: "US",
        bounds: null,
        centerLat: 38.7,
        centerLon: -9.1,
        refreshedAt: new Date(),
        geojson: null,
      }),
      update: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/template-resolver", () => ({
  resolveTemplate: vi.fn().mockResolvedValue({
    id: "tmpl-1",
    isActive: true,
    deprecatesAt: null,
    overpassQuery: "[out:json]; node; out;",
    name: "Test Template",
    description: "",
    category: "test",
    tags: [],
    translations: [],
  }),
}));

vi.mock("@/lib/area-boundary", () => ({
  fetchOsmRelationData: vi.fn(),
}));

vi.mock("@/lib/tiler/client", () => ({
  tilerEnabled: vi.fn(() => true),
  pulledGeojsonPath: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/dataset-count-probe", () => ({
  startCountProbe: vi.fn(),
}));

vi.mock("@/lib/umami", () => ({
  trackEventAfterRequest: vi.fn(),
}));

const visitorHeaders = new Headers({
  "x-forwarded-for": "1.2.3.4",
  "user-agent": "TestBrowser/1.0",
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => visitorHeaders),
}));

vi.mock("@/lib/template-locale", () => ({
  resolveTemplateForLocale: vi.fn((t) => t),
}));

vi.mock("@/lib/nominatim", () => ({
  getAreaDetailsById: vi.fn(),
}));

vi.mock("@/lib/area-refresh", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/area-refresh")>();
  return {
    ...actual,
    refreshAreaInfoIfStale: vi.fn((area: unknown) => Promise.resolve(area)),
  };
});

import {
  CreationBudgetUsedUpError,
  HumanCheckFailedError,
  NotFoundError,
  UnknownAreaError,
  getOrCreateDataset,
} from "@/lib/dataset-operations";
import { HOUR_MS } from "@/lib/time";
import { refreshAreaInfoIfStale } from "@/lib/area-refresh";
import { pulledGeojsonPath, tilerEnabled } from "@/lib/tiler/client";
import { startCountProbe } from "@/lib/dataset-count-probe";
import { prisma } from "@/lib/db";
import { fetchOsmRelationData } from "@/lib/area-boundary";
import { getAreaDetailsById } from "@/lib/nominatim";
import { trackEventAfterRequest } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { Prisma } from "@prisma/client";

const mockDatasetFindFirst = vi.mocked(prisma.dataset.findFirst);
const mockRefreshAreaInfoIfStale = vi.mocked(refreshAreaInfoIfStale);
const SIGNED_IN = { visit: "signedIn" } as const;
const isDown = () => Promise.reject(new Error("down"));

const existingDatasetRow = {
  id: "ds-1",
  templateId: "tmpl-1",
  areaId: 1,
  cityName: "Test City",
  bbox: null,
  dataCount: 5,
  lastChecked: new Date(),
  stats: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  isActive: true,
  isFeatured: true,
  template: { id: "tmpl-1", name: "Test", description: null, translations: [] },
  area: {
    id: 1,
    name: "Test City",
    countryCode: "US",
    bounds: "38.69,-9.2,38.79,-9.1",
    centerLat: 38.7,
    centerLon: -9.1,
    refreshedAt: new Date(),
  },
  user: null,
  savedBy: [],
};

describe("getOrCreateDataset — isFeatured passthrough", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("selects isFeatured and returns it so the toggle reflects real state", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    // The select must request isFeatured, otherwise the detail page button
    // always initializes to "not featured" regardless of the DB value.
    const selectArg = mockDatasetFindFirst.mock.calls[0]?.[0]?.select;
    expect(selectArg?.isFeatured).toBe(true);
    expect(dataset.isFeatured).toBe(true);
  });
});

describe("getOrCreateDataset — stored geojson", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports stored geojson without reading it", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);
    vi.mocked(prisma.dataset.count).mockResolvedValueOnce(1);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(mockDatasetFindFirst.mock.calls[0]?.[0]?.select).not.toHaveProperty(
      "geojson"
    );
    expect(dataset.hasGeojson).toBe(true);
  });

  it("reports the served bake's GeoJSON file", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce({
      ...existingDatasetRow,
      tilesServedJobId: "ds-1-100",
    } as never);
    vi.mocked(pulledGeojsonPath).mockResolvedValueOnce("tiles/ds-1-100.geojson");

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(pulledGeojsonPath).toHaveBeenCalledWith("ds-1-100");
    expect(dataset.hasGeojson).toBe(true);
  });

  it("reports no GeoJSON with neither a file nor the column", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(dataset.hasGeojson).toBe(false);
  });

  it("never reads the Area geojson", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    const select = mockDatasetFindFirst.mock.calls[0]?.[0]?.select;
    expect(select).toHaveProperty("area.select");
    expect(select).not.toHaveProperty("area.select.geojson");
  });
});

describe("getOrCreateDataset — area info refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hands the area to refreshAreaInfoIfStale without blocking the response", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);
    // Refresh is fire-and-forget; flush pending promises
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockRefreshAreaInfoIfStale).toHaveBeenCalledWith(
      existingDatasetRow.area
    );
  });

  it("starts no Area refresh for a signed-out view", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", {
      visit: "signedOut",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dataset.id).toBe("ds-1");
    expect(mockRefreshAreaInfoIfStale).not.toHaveBeenCalled();
  });
});

describe("getOrCreateDataset — signed-out view of a missing dataset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates nothing and reads no Area", async () => {
    await expect(
      getOrCreateDataset(1, "test-template", "en", { visit: "signedOut" })
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(prisma.dataset.create).not.toHaveBeenCalled();
    expect(prisma.area.findUnique).not.toHaveBeenCalled();
    expect(mockRefreshAreaInfoIfStale).not.toHaveBeenCalled();
  });
});

describe("getOrCreateDataset — creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.mocked(tilerEnabled).mockReturnValue(true);
  });

  it("creates a counting row and leaves the count probe to after the response", async () => {
    vi.mocked(prisma.dataset.create).mockResolvedValue({
      ...existingDatasetRow,
      dataCount: 0,
      tilesState: "counting",
    } as never);

    const { dataset, wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(wasCreated).toBe(true);
    expect(dataset.tilesState).toBe("counting");
    expect(vi.mocked(prisma.dataset.create).mock.calls[0][0].data).toMatchObject({
      tilesState: "counting",
      lastAttempted: expect.any(Date),
    });
    const { lastAttempted } = vi.mocked(prisma.dataset.create).mock.calls[0][0].data;
    expect(startCountProbe).toHaveBeenCalledWith(dataset.id, lastAttempted);
  });

  it("sends dataset_create after the response with the visitor's headers", async () => {
    vi.mocked(prisma.dataset.create).mockResolvedValue(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(trackEventAfterRequest).toHaveBeenCalledTimes(1);
    expect(trackEventAfterRequest).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.DATASET_CREATE,
      "/datasets/ds-1/create",
      visitorHeaders
    );
  });

  it("sends no dataset_create when the dataset already exists", async () => {
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(trackEventAfterRequest).not.toHaveBeenCalled();
  });

  it("sends no dataset_create when a concurrent visit created it first", async () => {
    vi.mocked(prisma.dataset.create).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      })
    );
    mockDatasetFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(dataset.id).toBe("ds-1");
    expect(trackEventAfterRequest).not.toHaveBeenCalled();
  });

  it("reads the Area without its geojson", async () => {
    vi.mocked(prisma.dataset.create).mockResolvedValue(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    const select = vi.mocked(prisma.area.findUnique).mock.calls[0]?.[0]?.select;
    expect(select).toHaveProperty("id");
    expect(select).not.toHaveProperty("geojson");
  });

  it("stores a new Area without reading its geojson back", async () => {
    vi.mocked(prisma.area.findUnique).mockResolvedValueOnce(null);
    vi.mocked(fetchOsmRelationData).mockResolvedValueOnce({
      name: "Test City",
      names: {},
      bounds: "38.69,-9.2,38.79,-9.1",
      convertedGeojson: { type: "FeatureCollection", features: [] },
    } as never);
    vi.mocked(getAreaDetailsById).mockResolvedValueOnce(null as never);
    vi.mocked(prisma.area.upsert).mockResolvedValueOnce({ id: 1, name: "Test City" } as never);
    vi.mocked(prisma.dataset.create).mockResolvedValue(existingDatasetRow as never);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    const select = vi.mocked(prisma.area.upsert).mock.calls[0]?.[0]?.select;
    expect(select).toHaveProperty("id");
    expect(select).not.toHaveProperty("geojson");
  });

  it("reports an Area that neither Overpass nor Nominatim knows as not found", async () => {
    vi.mocked(prisma.area.findUnique).mockResolvedValueOnce(null);
    vi.mocked(fetchOsmRelationData).mockResolvedValueOnce(null as never);
    vi.mocked(getAreaDetailsById).mockResolvedValueOnce(null as never);

    await expect(getOrCreateDataset(1, "test-template", "en", SIGNED_IN)).rejects.toBeInstanceOf(
      UnknownAreaError
    );
    expect(prisma.dataset.create).not.toHaveBeenCalled();
  });

  it.each([
    ["Overpass", isDown, async () => null],
    ["Nominatim", async () => null, isDown],
  ])("reports a fetch failure when %s is down and the other finds nothing", async (_, overpass, nominatim) => {
    vi.mocked(prisma.area.findUnique).mockResolvedValueOnce(null);
    vi.mocked(fetchOsmRelationData).mockImplementationOnce(overpass);
    vi.mocked(getAreaDetailsById).mockImplementationOnce(nominatim);

    const creation = getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    await expect(creation).rejects.not.toBeInstanceOf(NotFoundError);
    await expect(creation).rejects.toThrow("Failed to fetch area data: 1");
    expect(prisma.dataset.create).not.toHaveBeenCalled();
  });

  it("creates the Area from Nominatim when Overpass is down", async () => {
    vi.mocked(prisma.area.findUnique).mockResolvedValueOnce(null);
    vi.mocked(fetchOsmRelationData).mockRejectedValueOnce(new Error("down"));
    vi.mocked(getAreaDetailsById).mockResolvedValueOnce({ name: "Test City" } as never);
    vi.mocked(prisma.area.upsert).mockResolvedValueOnce({ id: 1, name: "Test City" } as never);
    vi.mocked(prisma.dataset.create).mockResolvedValue(existingDatasetRow as never);

    const { wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(wasCreated).toBe(true);
    expect(vi.mocked(prisma.area.upsert).mock.calls[0][0].create.name).toBe("Test City");
  });

  describe("without a tiler", () => {
    beforeEach(() => {
      vi.mocked(tilerEnabled).mockReturnValue(false);
    });

    it("refuses to create a dataset and writes no row", async () => {
      await expect(getOrCreateDataset(1, "test-template", "en", SIGNED_IN)).rejects.toThrow(
        "New datasets need a tiler"
      );

      expect(prisma.dataset.create).not.toHaveBeenCalled();
      expect(prisma.area.findUnique).not.toHaveBeenCalled();
      expect(startCountProbe).not.toHaveBeenCalled();
    });

    it("still returns a dataset that exists", async () => {
      mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

      const { dataset, wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

      expect(wasCreated).toBe(false);
      expect(dataset.id).toBe("ds-1");
    });
  });
});

describe("getOrCreateDataset — signed-out creation", () => {
  const passesHumanCheck = vi.fn<() => Promise<boolean>>();
  const SIGNED_OUT_CREATE = { visit: "signedOutCreate", passesHumanCheck } as const;
  const mockCount = vi.mocked(prisma.dataset.count);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "3");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
    vi.mocked(prisma.dataset.create).mockResolvedValue(existingDatasetRow as never);
    passesHumanCheck.mockResolvedValue(true);
  });

  it("refuses a failed human check without creating", async () => {
    mockCount.mockResolvedValueOnce(0);
    passesHumanCheck.mockResolvedValueOnce(false);

    await expect(
      getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE)
    ).rejects.toThrow(HumanCheckFailedError);

    expect(prisma.area.findUnique).not.toHaveBeenCalled();
    expect(prisma.dataset.create).not.toHaveBeenCalled();
    expect(trackEventAfterRequest).toHaveBeenCalledTimes(1);
    expect(trackEventAfterRequest).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ANON_CREATE_UNVERIFIED,
      "/datasets/create/unverified",
      visitorHeaders
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates a counting row while the hourly budget has room", async () => {
    mockCount.mockResolvedValueOnce(2);

    const { dataset, wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);

    expect(wasCreated).toBe(true);
    expect(dataset.id).toBe("ds-1");
    expect(startCountProbe).toHaveBeenCalledTimes(1);
  });

  it("counts every Dataset created in the last hour", async () => {
    mockCount.mockResolvedValueOnce(0);
    const now = new Date("2026-06-01T12:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);

    try {
      await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);
    } finally {
      vi.useRealTimers();
    }

    expect(mockCount.mock.calls[0]?.[0]?.where).toEqual({
      createdAt: { gte: new Date(now.getTime() - HOUR_MS) },
    });
  });

  it("sends dataset_create and anon_dataset_create", async () => {
    mockCount.mockResolvedValueOnce(0);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);

    expect(trackEventAfterRequest).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.DATASET_CREATE,
      "/datasets/ds-1/create",
      visitorHeaders
    );
    expect(trackEventAfterRequest).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ANON_DATASET_CREATE,
      "/datasets/ds-1/create",
      visitorHeaders
    );
  });

  it("refuses once the budget is used up, before any Area or Overpass work", async () => {
    mockCount.mockResolvedValueOnce(3);

    await expect(
      getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE)
    ).rejects.toThrow(CreationBudgetUsedUpError);

    expect(prisma.area.findUnique).not.toHaveBeenCalled();
    expect(fetchOsmRelationData).not.toHaveBeenCalled();
    expect(prisma.dataset.create).not.toHaveBeenCalled();
    expect(startCountProbe).not.toHaveBeenCalled();
    expect(trackEventAfterRequest).toHaveBeenCalledTimes(1);
    expect(trackEventAfterRequest).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ANON_CREATE_CAPPED,
      "/datasets/create/budget-used-up",
      visitorHeaders
    );
  });

  it.each([
    ["zero", "0"],
    ["unset", undefined],
    ["not a number", "many"],
  ])("refuses with a budget that is %s, without a human check", async (_, budget) => {
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", budget);
    mockCount.mockResolvedValueOnce(0);

    await expect(
      getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE)
    ).rejects.toThrow(CreationBudgetUsedUpError);

    expect(prisma.dataset.create).not.toHaveBeenCalled();
    expect(passesHumanCheck).not.toHaveBeenCalled();
  });

  it.each([["TURNSTILE_SITE_KEY"], ["TURNSTILE_SECRET_KEY"]])(
    "refuses like a zero budget without %s",
    async (key) => {
      vi.stubEnv(key, undefined);

      await expect(
        getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE)
      ).rejects.toThrow(CreationBudgetUsedUpError);

      expect(passesHumanCheck).not.toHaveBeenCalled();
    }
  );

  it("returns an existing Dataset without counting the budget or sending a creation event", async () => {
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "0");
    mockDatasetFindFirst.mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset, wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);

    expect(wasCreated).toBe(false);
    expect(dataset.id).toBe("ds-1");
    expect(mockCount).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { createdAt: expect.anything() } })
    );
    expect(trackEventAfterRequest).not.toHaveBeenCalled();
    expect(mockRefreshAreaInfoIfStale).not.toHaveBeenCalled();
    expect(passesHumanCheck).not.toHaveBeenCalled();
  });

  it("returns the Dataset a concurrent visit created, with no creation event", async () => {
    mockCount.mockResolvedValueOnce(0);
    vi.mocked(prisma.dataset.create).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      })
    );
    mockDatasetFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(existingDatasetRow as never);

    const { dataset } = await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);

    expect(dataset.id).toBe("ds-1");
    expect(trackEventAfterRequest).not.toHaveBeenCalled();
  });

  it("refuses an Area that is not stored, without asking Overpass or Nominatim", async () => {
    mockCount.mockResolvedValueOnce(0);
    vi.mocked(prisma.area.findUnique).mockResolvedValueOnce(null);

    await expect(
      getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE)
    ).rejects.toBeInstanceOf(UnknownAreaError);

    expect(fetchOsmRelationData).not.toHaveBeenCalled();
    expect(getAreaDetailsById).not.toHaveBeenCalled();
    expect(prisma.dataset.create).not.toHaveBeenCalled();
  });

  it("creates on the stored Area without refreshing it", async () => {
    mockCount.mockResolvedValueOnce(0);

    await getOrCreateDataset(1, "test-template", "en", SIGNED_OUT_CREATE);

    expect(mockRefreshAreaInfoIfStale).not.toHaveBeenCalled();
    expect(prisma.dataset.create).toHaveBeenCalledTimes(1);
  });

  it("a signed-in visit ignores a used-up budget", async () => {
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "0");

    const { wasCreated } = await getOrCreateDataset(1, "test-template", "en", SIGNED_IN);

    expect(wasCreated).toBe(true);
    expect(trackEventAfterRequest).not.toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ANON_DATASET_CREATE,
      expect.anything(),
      expect.anything()
    );
  });
});
