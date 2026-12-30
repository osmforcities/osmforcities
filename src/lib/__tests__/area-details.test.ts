import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

vi.mock("@/lib/logger", () => ({ createLogger: () => mockLogger }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: { area: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() } },
}));
vi.mock("@/lib/nominatim", () => ({
  lookupAreas: vi.fn(),
  LOOKUP_BATCH_SIZE: 50,
  NOMINATIM_MAX_WAIT_MS: 5000,
}));
vi.mock("@/lib/area-boundary", () => ({
  fetchOsmRelationData: vi.fn(),
  getAreaBoundary: vi.fn(),
}));

import { fetchOsmRelationData, getAreaBoundary } from "@/lib/area-boundary";
import { auth } from "@/auth";
import {
  AREA_DETAILS_LOOKUPS_PER_RUN,
  getAreaDetails,
  storeAreaLookups,
} from "@/lib/area-details";
import { AREA_INFO_TTL_DAYS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { lookupAreas } from "@/lib/nominatim";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { Prisma } from "@prisma/client";
import type { Area } from "@/types/area";
import { DAY_MS } from "@/lib/time";

const LISBON = 5400890;
const NOW = new Date("2026-12-01T12:00:00.000Z");

const lisbonInPortuguese: Area = {
  id: LISBON,
  name: "Lisboa",
  names: { default: "Lisboa", en: "Lisbon", pt: "Lisboa" },
  displayName: "Lisboa, Portugal",
  osmType: "relation",
  class: "boundary",
  type: "administrative",
  boundingBox: [38.69, -9.23, 38.8, -9.09],
  centerLat: 38.7078,
  centerLon: -9.1366,
  countryCode: "pt",
  country: "Portugal",
  population: 545796,
  isCapital: true,
  wikidata: "Q597",
};
const lisbonInGerman: Area = {
  ...lisbonInPortuguese,
  name: "Lissabon",
  displayName: "Lissabon, Bezirk Lissabon, Portugal",
  state: "Bezirk Lissabon",
};
const portugueseNames = { name: "Lisboa", displayName: "Lisboa, Portugal", country: "Portugal" };
const germanNames = {
  name: "Lissabon",
  displayName: "Lissabon, Bezirk Lissabon, Portugal",
  country: "Portugal",
  state: "Bezirk Lissabon",
};

const PORTO = 3372453;
const portoInPortuguese: Area = {
  ...lisbonInPortuguese,
  id: PORTO,
  name: "Porto",
  names: { default: "Porto", en: "Porto" },
  displayName: "Porto, Portugal",
  isCapital: false,
  wikidata: "Q36433",
};

const mockAuth = vi.mocked(auth as () => Promise<{ user?: { id: string } } | null>);
const mockFindUnique = vi.mocked(prisma.area.findUnique);
const mockFindMany = vi.mocked(prisma.area.findMany);
const mockUpsert = vi.mocked(prisma.area.upsert);
const mockLookup = vi.mocked(lookupAreas);

function daysAgo(days: number) {
  return new Date(NOW.getTime() - days * DAY_MS).toISOString();
}

function areaRowWith(details: unknown) {
  mockFindUnique.mockResolvedValue({ details } as never);
}

describe("getAreaDetails", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    mockAuth.mockResolvedValue({ user: { id: "user-1" } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("serves fresh stored details without a lookup", async () => {
    areaRowWith({
      newestLookup: lisbonInPortuguese,
      localized: { "pt-BR": { storedAt: daysAgo(1), ...portugueseNames } },
    });

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
    expect(mockLookup).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("names the Area in the asked locale when the newest lookup was in another one", async () => {
    areaRowWith({
      newestLookup: lisbonInGerman,
      localized: {
        "pt-BR": { storedAt: daysAgo(2), ...portugueseNames },
        de: { storedAt: daysAgo(1), ...germanNames },
      },
    });

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it("looks up an Area that is not stored and creates its row, with no dataset and no Overpass request", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockLookup.mockResolvedValue([lisbonInGerman]);

    expect(await getAreaDetails(LISBON, "de")).toEqual(lisbonInGerman);

    expect(mockLookup).toHaveBeenCalledExactlyOnceWith([LISBON], "de", { maxWaitMs: 5000 });
    const { where, create, update } = mockUpsert.mock.calls[0][0];
    const details = {
      newestLookup: lisbonInGerman,
      localized: { de: { storedAt: NOW.toISOString(), ...germanNames } },
    };
    expect(where).toEqual({ id: LISBON });
    expect(update).toEqual({ details });
    expect(create).toEqual({
      id: LISBON,
      name: "Lisboa",
      names: lisbonInGerman.names,
      countryCode: "pt",
      centerLat: 38.7078,
      centerLon: -9.1366,
      details,
    });
    expect(fetchOsmRelationData).not.toHaveBeenCalled();
    expect(getAreaBoundary).not.toHaveBeenCalled();
  });

  it("looks up again once the stored details are older than the Area refresh period", async () => {
    areaRowWith({
      newestLookup: { ...lisbonInPortuguese, population: 1 },
      localized: { "pt-BR": { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...portugueseNames } },
    });
    mockLookup.mockResolvedValue([lisbonInPortuguese]);

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
    expect(mockUpsert.mock.calls[0][0].update).toEqual({
      details: {
        newestLookup: lisbonInPortuguese,
        localized: { "pt-BR": { storedAt: NOW.toISOString(), ...portugueseNames } },
      },
    });
  });

  it("looks up a locale that is not stored yet and keeps the stored ones", async () => {
    const portuguese = { storedAt: daysAgo(1), ...portugueseNames };
    areaRowWith({ newestLookup: lisbonInPortuguese, localized: { "pt-BR": portuguese } });
    mockLookup.mockResolvedValue([lisbonInGerman]);

    expect(await getAreaDetails(LISBON, "de")).toEqual(lisbonInGerman);
    expect(mockLookup).toHaveBeenCalledExactlyOnceWith([LISBON], "de", { maxWaitMs: 5000 });
    expect(mockUpsert.mock.calls[0][0].update).toEqual({
      details: {
        newestLookup: lisbonInGerman,
        localized: {
          "pt-BR": portuguese,
          de: { storedAt: NOW.toISOString(), ...germanNames },
        },
      },
    });
  });

  it("serves expired stored details when the lookup fails", async () => {
    areaRowWith({
      newestLookup: lisbonInPortuguese,
      localized: { "pt-BR": { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...portugueseNames } },
    });
    mockLookup.mockResolvedValue(null);

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("serves the newest stored lookup when the lookup fails for a locale that is not stored", async () => {
    areaRowWith({
      newestLookup: lisbonInGerman,
      localized: { de: { storedAt: daysAgo(1), ...germanNames } },
    });
    mockLookup.mockResolvedValue(null);

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInGerman);
  });

  it("returns null when the lookup fails and nothing is stored", async () => {
    areaRowWith(null);
    mockLookup.mockResolvedValue(null);

    expect(await getAreaDetails(LISBON, "pt-BR")).toBeNull();
  });

  it("returns the lookup result when storing it fails", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockLookup.mockResolvedValue([lisbonInPortuguese]);
    mockUpsert.mockRejectedValue(new Error("db down"));

    expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
  });

  describe("for a signed-out visitor", () => {
    beforeEach(() => {
      mockAuth.mockResolvedValue(null);
    });

    it("serves fresh stored details without a lookup", async () => {
      areaRowWith({
        newestLookup: lisbonInPortuguese,
        localized: { "pt-BR": { storedAt: daysAgo(1), ...portugueseNames } },
      });

      expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
      expect(mockLookup).not.toHaveBeenCalled();
    });

    it("serves expired stored details without a lookup", async () => {
      areaRowWith({
        newestLookup: lisbonInGerman,
        localized: {
          "pt-BR": { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...portugueseNames },
          de: { storedAt: daysAgo(1), ...germanNames },
        },
      });

      expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInPortuguese);
      expect(mockLookup).not.toHaveBeenCalled();
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it("serves the newest stored lookup when only another locale is stored", async () => {
      areaRowWith({
        newestLookup: lisbonInGerman,
        localized: { de: { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...germanNames } },
      });

      expect(await getAreaDetails(LISBON, "pt-BR")).toEqual(lisbonInGerman);
      expect(mockLookup).not.toHaveBeenCalled();
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it("returns null without a lookup when nothing is stored, and creates no row", async () => {
      mockFindUnique.mockResolvedValue(null);

      expect(await getAreaDetails(LISBON, "pt-BR")).toBeNull();
      expect(mockLookup).not.toHaveBeenCalled();
      expect(mockUpsert).not.toHaveBeenCalled();
    });
  });
});

describe("storeAreaLookups", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores every Area for the locale, with no lookup, no dataset and no Overpass request", async () => {
    const german = { storedAt: daysAgo(3), ...germanNames };
    mockFindMany.mockResolvedValue([
      { id: LISBON, details: { newestLookup: lisbonInGerman, localized: { de: german } } },
    ] as never);

    await storeAreaLookups([lisbonInPortuguese, portoInPortuguese], "pt-BR");

    expect(mockFindMany.mock.calls[0][0]?.where).toEqual({ id: { in: [LISBON, PORTO] } });
    const [lisbon, porto] = mockUpsert.mock.calls.map(([upsert]) => upsert);
    expect(lisbon.where).toEqual({ id: LISBON });
    expect(lisbon.update).toEqual({
      details: {
        newestLookup: lisbonInPortuguese,
        localized: {
          de: german,
          "pt-BR": { storedAt: NOW.toISOString(), ...portugueseNames },
        },
      },
    });
    const portoDetails = {
      newestLookup: portoInPortuguese,
      localized: {
        "pt-BR": {
          storedAt: NOW.toISOString(),
          name: "Porto",
          displayName: "Porto, Portugal",
          country: "Portugal",
        },
      },
    };
    expect(porto.create).toEqual({
      id: PORTO,
      name: "Porto",
      names: portoInPortuguese.names,
      countryCode: "pt",
      centerLat: 38.7078,
      centerLon: -9.1366,
      details: portoDetails,
    });
    expect(porto.update).toEqual({ details: portoDetails });
    expect(mockLookup).not.toHaveBeenCalled();
    expect(fetchOsmRelationData).not.toHaveBeenCalled();
    expect(getAreaBoundary).not.toHaveBeenCalled();
  });

  it("reads and writes nothing for an empty result", async () => {
    await storeAreaLookups([], "pt-BR");

    expect(mockFindMany).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("does not throw when the database is down", async () => {
    mockFindMany.mockRejectedValue(new Error("db down"));

    await expect(storeAreaLookups([lisbonInPortuguese], "pt-BR")).resolves.toEqual([]);
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});

describe("refreshStoredAreaDetails", () => {
  const mockLookupAreas = vi.mocked(lookupAreas);
  const everyLocaleFresh = Object.fromEntries(
    AVAILABLE_LOCALES.map((locale) => [locale, { storedAt: daysAgo(1), ...portugueseNames }])
  );
  const areaRow = (id: number, localized: object | null, datasets = 1) => ({
    id,
    details: localized && { newestLookup: lisbonInPortuguese, localized },
    _count: { datasets },
  });
  const lookedUp = () =>
    mockLookupAreas.mock.calls.map(([areaIds, locale]) => ({ areaIds, locale }));

  let refreshStoredAreaDetails: typeof import("@/lib/area-details").refreshStoredAreaDetails;

  beforeEach(async () => {
    vi.resetModules();
    ({ refreshStoredAreaDetails } = await import("@/lib/area-details"));
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    mockLookupAreas.mockImplementation(async (areaIds) =>
      areaIds.map((id) => ({ ...lisbonInPortuguese, id }))
    );
    mockFindMany.mockResolvedValueOnce([] as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function areaRows(rows: ReturnType<typeof areaRow>[]) {
    mockFindMany.mockReset();
    mockFindMany.mockResolvedValueOnce(rows as never).mockResolvedValue([] as never);
  }

  it("reads only Areas with a dataset or with no stored details", async () => {
    await refreshStoredAreaDetails();

    expect(mockFindMany.mock.calls[0][0]?.where).toEqual({
      OR: [{ details: { equals: Prisma.AnyNull } }, { datasets: { some: {} } }],
    });
  });

  it("looks up a locale whose details are older than the Area refresh period and stores the answer", async () => {
    areaRows([
      areaRow(LISBON, {
        ...everyLocaleFresh,
        "pt-BR": { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...portugueseNames },
      }),
    ]);

    const result = await refreshStoredAreaDetails();

    expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "pt-BR" }]);
    expect(mockUpsert.mock.calls[0][0].update).toMatchObject({
      details: { localized: { "pt-BR": { storedAt: NOW.toISOString() } } },
    });
    expect(result).toEqual({ lookups: 1, failed: 0, refreshed: 1 });
  });

  it("looks up the supported locales an Area with a dataset does not have yet, up to the lookup limit", async () => {
    areaRows([areaRow(LISBON, { "pt-BR": everyLocaleFresh["pt-BR"] })]);

    await refreshStoredAreaDetails();

    const missing = AVAILABLE_LOCALES.filter((locale) => locale !== "pt-BR");
    expect(lookedUp()).toEqual(
      missing
        .slice(0, AREA_DETAILS_LOOKUPS_PER_RUN)
        .map((locale) => ({ areaIds: [LISBON], locale }))
    );
  });

  it("does not look up an Area with no dataset and stored details", async () => {
    areaRows([areaRow(LISBON, { "pt-BR": everyLocaleFresh["pt-BR"] }, 0)]);

    const result = await refreshStoredAreaDetails();

    expect(mockLookupAreas).not.toHaveBeenCalled();
    expect(result).toEqual({ lookups: 0, failed: 0, refreshed: 0 });
  });

  it("looks up an Area with no stored details once, in the default locale, with or without a dataset", async () => {
    areaRows([areaRow(LISBON, null, 0), areaRow(PORTO, null, 1)]);

    await refreshStoredAreaDetails();

    expect(lookedUp()).toEqual([
      { areaIds: [LISBON, PORTO], locale: "en" },
      { areaIds: [PORTO], locale: AVAILABLE_LOCALES[1] },
    ]);
  });

  it("carries at most 50 Areas in one lookup, oldest details first", async () => {
    const stale = (index: number) => ({
      ...everyLocaleFresh,
      en: { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1 + index), ...portugueseNames },
    });
    const rows = Array.from({ length: 120 }, (_, index) => areaRow(index + 1, stale(index)));
    areaRows(rows);

    await refreshStoredAreaDetails();

    const oldestFirst = rows.map((row) => row.id).reverse();
    expect(lookedUp()).toEqual([
      { areaIds: oldestFirst.slice(0, 50), locale: "en" },
      { areaIds: oldestFirst.slice(50, 100), locale: "en" },
    ]);
  });

  it("stops at its lookup limit and leaves the rest for the next run", async () => {
    areaRows([areaRow(LISBON, {})]);

    const result = await refreshStoredAreaDetails();

    expect(mockLookupAreas).toHaveBeenCalledTimes(AREA_DETAILS_LOOKUPS_PER_RUN);
    expect(AREA_DETAILS_LOOKUPS_PER_RUN).toBeLessThan(AVAILABLE_LOCALES.length);
    expect(result.lookups).toBe(AREA_DETAILS_LOOKUPS_PER_RUN);
  });

  describe("when a lookup leaves an Area without stored details", () => {
    const lisbonDueInEnglish = () => [
      areaRow(LISBON, {
        ...everyLocaleFresh,
        en: { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1), ...portugueseNames },
      }),
    ];

    async function runAfter(elapsedMs: number, rows = lisbonDueInEnglish()) {
      vi.setSystemTime(NOW.getTime() + elapsedMs);
      mockLookupAreas.mockClear();
      areaRows(rows);
      return refreshStoredAreaDetails();
    }

    it("asks for it again in that locale only after 24 hours", async () => {
      mockLookupAreas.mockResolvedValue([]);

      await runAfter(0);
      expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "en" }]);

      expect(await runAfter(DAY_MS - 1)).toEqual({ lookups: 0, failed: 0, refreshed: 0 });
      expect(mockLookupAreas).not.toHaveBeenCalled();

      await runAfter(DAY_MS);
      expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "en" }]);
    });

    it("still asks for it in another locale", async () => {
      mockLookupAreas.mockResolvedValue([]);
      await runAfter(0);

      await runAfter(1, [areaRow(LISBON, { ...everyLocaleFresh, en: undefined, de: undefined })]);

      expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "de" }]);
    });

    it("logs the ids and locale of the missing Areas only", async () => {
      mockLookupAreas.mockResolvedValue([portoInPortuguese]);

      await runAfter(0, [areaRow(LISBON, null, 0), areaRow(PORTO, null, 0)]);

      expect(mockLogger.warn).toHaveBeenCalledExactlyOnceWith(
        "Areas missing from Nominatim lookup",
        { areaIds: [LISBON], locale: "en" }
      );
    });

    it("retries on the next run when the lookup failed", async () => {
      mockLookupAreas.mockResolvedValue(null);

      await runAfter(0);
      await runAfter(1);

      expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "en" }]);
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it("retries on the next run when the Area was returned but not written", async () => {
      mockUpsert.mockRejectedValue(new Error("db down"));

      await runAfter(0);
      await runAfter(1);

      expect(lookedUp()).toEqual([{ areaIds: [LISBON], locale: "en" }]);
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });
  });

  it("puts Areas whose details were not written behind older due details on the next run", async () => {
    const unwritten = Array.from({ length: 100 }, (_, index) => areaRow(900_001 + index, null, 0));
    const lisbon = areaRow(LISBON, {
      ...everyLocaleFresh,
      en: { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 10), ...portugueseNames },
    });
    mockUpsert.mockImplementation((async (args: { where: { id: number } }) => {
      if (args.where.id !== LISBON) throw new Error("db down");
      return {};
    }) as never);

    areaRows([...unwritten, lisbon]);
    await refreshStoredAreaDetails();
    expect(lookedUp().flatMap(({ areaIds }) => areaIds)).not.toContain(LISBON);

    mockLookupAreas.mockClear();
    areaRows([...unwritten, lisbon]);
    await refreshStoredAreaDetails();
    expect(lookedUp()[0].areaIds[0]).toBe(LISBON);
  });

  it("puts a failed lookup's Areas behind other due details on the next run", async () => {
    const stale = (index: number) => ({
      ...everyLocaleFresh,
      en: { storedAt: daysAgo(AREA_INFO_TTL_DAYS + 1 + index), ...portugueseNames },
    });
    const rows = Array.from({ length: 150 }, (_, index) => areaRow(800_001 + index, stale(index)));
    const oldestFirst = rows.map((row) => row.id).reverse();
    mockLookupAreas.mockResolvedValue(null);

    areaRows(rows);
    await refreshStoredAreaDetails();
    expect(lookedUp()[0].areaIds).toEqual(oldestFirst.slice(0, 50));

    mockLookupAreas.mockClear();
    areaRows(rows);
    await refreshStoredAreaDetails();
    expect(lookedUp()[0].areaIds).toEqual(oldestFirst.slice(100, 150));
  });

  it("stores nothing for a failed lookup, counts it and goes on with the next one", async () => {
    areaRows([areaRow(LISBON, {})]);
    mockLookupAreas.mockResolvedValueOnce(null);

    const result = await refreshStoredAreaDetails();

    expect(mockLookupAreas).toHaveBeenCalledTimes(AREA_DETAILS_LOOKUPS_PER_RUN);
    expect(mockUpsert).toHaveBeenCalledTimes(AREA_DETAILS_LOOKUPS_PER_RUN - 1);
    expect(result).toEqual({
      lookups: AREA_DETAILS_LOOKUPS_PER_RUN,
      failed: 1,
      refreshed: 1,
    });
  });

  it("counts as refreshed only the Areas whose details were written", async () => {
    areaRows([areaRow(LISBON, null, 0), areaRow(PORTO, null, 0)]);
    mockUpsert.mockResolvedValueOnce({} as never).mockRejectedValueOnce(new Error("db down"));

    const result = await refreshStoredAreaDetails();

    expect(result).toEqual({ lookups: 1, failed: 0, refreshed: 1 });
  });

  it("does not throw when the database is down", async () => {
    mockFindMany.mockReset();
    mockFindMany.mockRejectedValue(new Error("db down"));

    await expect(refreshStoredAreaDetails()).resolves.toEqual({
      lookups: 0,
      failed: 0,
      refreshed: 0,
    });
  });
});
