import { describe, it, expect } from "vitest";
import { featuredHeroWhere, heroTiles } from "../featured-hero";
import type { FilterDimension } from "../filter-dimensions";
import { SECOND_MS } from "@/lib/time";

const surfaceDimension: FilterDimension = {
  kind: "tag",
  key: "surface",
  values: [{ value: "asphalt", count: 10 }],
  missing: 2,
};
const lanesDimension: FilterDimension = {
  kind: "tag",
  key: "lanes",
  values: [{ value: "2", count: 4 }],
  missing: 0,
};

const BAKE_ISO = "2026-11-29T12:00:00.000Z";

const servedRow = {
  tilesServedJobId: "ds-1-3",
  tilesUpdatedAt: new Date(BAKE_ISO),
  dataCount: 500,
  bbox: [4.7, 52.2, 5.1, 52.5],
  stats: {
    geometryMix: {
      points: 12,
      lines: 0,
      areas: 488,
      lineKm: 0,
      areaKm2: 3,
      pointsPerKm2: 40,
      areasPerKm2: 900,
    },
    filterDimensions: [surfaceDimension, lanesDimension],
  },
};

describe("featuredHeroWhere", () => {
  it("picks only featured rows with a served archive", () => {
    expect(featuredHeroWhere()).toEqual({
      isFeatured: true,
      dataCount: { gt: 0 },
      tilesServedJobId: { not: null },
    });
  });
});

describe("heroTiles", () => {
  it("is null for a row with no served archive", () => {
    expect(heroTiles({ ...servedRow, tilesServedJobId: null })).toBeNull();
  });

  it("points at the served archive with the stored local density, bbox, dimensions and Bake clock", () => {
    expect(heroTiles(servedRow)).toEqual({
      url: "pmtiles:///api/tiles/ds-1-3.pmtiles",
      profile: expect.objectContaining({ pointsPerKm2: 40, areasPerKm2: 900, meanAreaKm2: 3 / 488 }),
      bbox: [4.7, 52.2, 5.1, 52.5],
      filterDimensions: [surfaceDimension, lanesDimension],
      ageClockS: Date.parse(BAKE_ISO) / SECOND_MS,
    });
  });

  it("reads the Bake clock from the cached row's ISO string", () => {
    expect(heroTiles({ ...servedRow, tilesUpdatedAt: BAKE_ISO })?.ageClockS).toBe(
      Date.parse(BAKE_ISO) / SECOND_MS
    );
  });

  it("falls back to a density over the bbox and no dimensions when stats are missing", () => {
    expect(heroTiles({ ...servedRow, stats: null })).toMatchObject({
      // 4 x 500 features over a bbox of about 902 km2
      profile: {
        pointsPerKm2: expect.closeTo(2.22, 2),
        areasPerKm2: expect.closeTo(2.22, 2),
      },
      filterDimensions: [],
    });
  });

  it("drops a malformed stored bbox", () => {
    expect(heroTiles({ ...servedRow, bbox: [1, 2] })?.bbox).toBeNull();
    expect(heroTiles({ ...servedRow, bbox: null })?.bbox).toBeNull();
  });
});
