import { describe, expect, it } from "vitest";
import { geometryProfile, type CellOverlap } from "@/lib/geometry-profile";
import type { GeometryMix } from "@/schemas/dataset";
import { DEFAULT_STYLE_KNOBS, markerSizePx, markerStartZoom } from "../map-style";

const UTRECHT_BBOX = [4.9957, 52.0422, 5.1585, 52.1249];
const SAO_PAULO_BBOX = [-46.8226, -23.9112, -46.3662, -23.3741];

function profileOf(mix: Partial<GeometryMix>, bbox = UTRECHT_BBOX) {
  return geometryProfile({
    dataCount: 0,
    bbox,
    stats: {
      geometryMix: { points: 0, lines: 0, areas: 0, lineKm: 0, areaKm2: 0, ...mix },
    },
  });
}

const ladder = (...shares: number[]): CellOverlap =>
  [1024, 512, 256, 128, 64, 32, 16].map((size, i) => [size, shares[i]]);

// Stored stats of the dev gallery datasets
const gallery = {
  poolsUtrecht: profileOf({
    points: 2,
    areas: 91,
    areaKm2: 0.0062,
    cellOverlap: ladder(0.6559, 0.4409, 0.3441, 0.1935, 0.0753, 0.0323, 0),
  }),
  schoolsAmsterdam: profileOf(
    {
      points: 137,
      areas: 216,
      areaKm2: 0.817,
      cellOverlap: ladder(0.7054, 0.4278, 0.2351, 0.1501, 0.0737, 0.0227, 0.0057),
    },
    [4.7752, 52.2894, 5.0198, 52.4214]
  ),
  hospitalsAltamira: profileOf(
    {
      points: 2,
      areas: 6,
      areaKm2: 0.0399,
      cellOverlap: ladder(0.375, 0.25, 0.125, 0.125, 0.125, 0, 0),
    },
    [-52.2245, -3.2111, -52.2058, -3.1765]
  ),
  busStopsSaoPaulo: profileOf(
    {
      points: 18325,
      lines: 29,
      areas: 4,
      areaKm2: 0.0065,
      cellOverlap: ladder(0.9419, 0.8116, 0.526, 0.2538, 0.1153, 0.0413, 0.0095),
    },
    SAO_PAULO_BBOX
  ),
  buildingsZandvoort: profileOf(
    {
      points: 12,
      areas: 10100,
      areaKm2: 0.795,
      cellOverlap: ladder(0.9969, 0.9938, 0.9859, 0.9639, 0.9017, 0.7486, 0.4893),
    },
    [4.5037, 52.3183, 4.5871, 52.4011]
  ),
  treesAmsterdam: profileOf(
    {
      points: 47857,
      lines: 2186,
      cellOverlap: ladder(0.9959, 0.9882, 0.9711, 0.934, 0.8511, 0.6795, 0.388),
    },
    [4.7311, 52.2814, 5.0522, 52.4294]
  ),
  parksAmsterdam: profileOf(
    {
      points: 5,
      areas: 270,
      areaKm2: 22.82,
      cellOverlap: ladder(0.6218, 0.3964, 0.2109, 0.1309, 0.0582, 0.04, 0.0218),
    },
    [4.7549, 52.2897, 5.0305, 52.4255]
  ),
  cyclewaysAmsterdam: profileOf({ lines: 9070, lineKm: 826, cellOverlap: [] }),
};

describe("markerStartZoom", () => {
  it("starts sparse datasets at city zoom", () => {
    expect(markerStartZoom(gallery.poolsUtrecht)).toBe(11);
    expect(markerStartZoom(gallery.schoolsAmsterdam)).toBe(11);
    expect(markerStartZoom(gallery.hospitalsAltamira)).toBe(11);
  });

  it("starts dense bus stops a couple of zooms later", () => {
    expect(markerStartZoom(gallery.busStopsSaoPaulo)).toBeCloseTo(13.1, 1);
  });

  it("gives textures no markers", () => {
    expect(markerStartZoom(gallery.buildingsZandvoort)).toBeNull();
    expect(markerStartZoom(gallery.treesAmsterdam)).toBeNull();
  });

  it("gives large areas no markers", () => {
    expect(markerStartZoom(gallery.parksAmsterdam)).toBeNull();
  });

  it("judges area size only where polygons are the main kind", () => {
    const mostlyPoints = profileOf({
      points: 300,
      areas: 10,
      areaKm2: 1,
      cellOverlap: ladder(0.1, 0, 0, 0, 0, 0, 0),
    });
    expect(markerStartZoom(mostlyPoints)).toBe(11);
  });

  it("gives no markers without crowding numbers", () => {
    expect(markerStartZoom(profileOf({ points: 2 }))).toBeNull();
    expect(markerStartZoom(gallery.cyclewaysAmsterdam)).toBeNull();
  });

  it("reads the start zoom between the two measured cells around the limit", () => {
    const crowdedTo256 = profileOf({ points: 50, cellOverlap: ladder(0.95, 0.9, 0.8, 0.7, 0.5, 0.2, 0) });
    const zoom = markerStartZoom(crowdedTo256);
    // 0.75 lies halfway between the 256 m and 128 m shares
    const halfwayCellM = 256 * Math.SQRT1_2;
    const metresPerPxAtZ0 = (40_075_016.686 * Math.cos(52.08355 * (Math.PI / 180))) / 512;
    const reachPx = 2 * markerSizePx(DEFAULT_STYLE_KNOBS.marker);
    expect(zoom).toBeCloseTo(Math.log2((reachPx * metresPerPxAtZ0) / halfwayCellM), 5);
  });

  it("reaches twice the 27 px marker", () => {
    expect(markerSizePx(DEFAULT_STYLE_KNOBS.marker)).toBe(27);
  });

  it("reads the cells in any stored order", () => {
    const ascending = [...ladder(0.6559, 0.4409, 0.3441, 0.1935, 0.0753, 0.0323, 0)].reverse();
    expect(markerStartZoom(profileOf({ points: 2, areas: 91, areaKm2: 0.0062, cellOverlap: ascending }))).toBe(11);
    const busStops = gallery.busStopsSaoPaulo;
    const reversed = { ...busStops, cellOverlap: [...busStops.cellOverlap!].reverse() };
    expect(markerStartZoom(reversed)).toBeCloseTo(13.1, 1);
  });

  it("gives no markers without a location", () => {
    expect(markerStartZoom({ ...gallery.poolsUtrecht, latitude: undefined })).toBeNull();
  });

  it("follows the zoom limit knobs", () => {
    const knobs = {
      ...DEFAULT_STYLE_KNOBS,
      marker: { ...DEFAULT_STYLE_KNOBS.marker, earliestZoom: 12, latestZoom: 13 },
    };
    expect(markerStartZoom(gallery.poolsUtrecht, knobs)).toBe(12);
    expect(markerStartZoom(gallery.busStopsSaoPaulo, knobs)).toBeNull();
  });
});
