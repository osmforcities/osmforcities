import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: { area: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() } },
}));
vi.mock("@/lib/nominatim", () => ({ getAreaDetailsById: vi.fn() }));
vi.mock("@/lib/area-boundary", () => ({
  fetchOsmRelationData: vi.fn(),
  getAreaBoundary: vi.fn(),
}));

import { fetchOsmRelationData, getAreaBoundary } from "@/lib/area-boundary";
import { auth } from "@/auth";
import { getAreaDetails, storeAreaLookups } from "@/lib/area-details";
import { AREA_INFO_TTL_DAYS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getAreaDetailsById } from "@/lib/nominatim";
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
const mockLookup = vi.mocked(getAreaDetailsById);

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
    mockLookup.mockResolvedValue(lisbonInGerman);

    expect(await getAreaDetails(LISBON, "de")).toEqual(lisbonInGerman);

    expect(mockLookup).toHaveBeenCalledExactlyOnceWith(LISBON, "de");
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
    mockLookup.mockResolvedValue(lisbonInPortuguese);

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
    mockLookup.mockResolvedValue(lisbonInGerman);

    expect(await getAreaDetails(LISBON, "de")).toEqual(lisbonInGerman);
    expect(mockLookup).toHaveBeenCalledExactlyOnceWith(LISBON, "de");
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
    mockLookup.mockResolvedValue(lisbonInPortuguese);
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

    await expect(storeAreaLookups([lisbonInPortuguese], "pt-BR")).resolves.toBeUndefined();
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
