import { describe, expect, it } from "vitest";
import { geometryProfile } from "@/lib/geometry-profile";

const mix = { points: 10, lines: 0, areas: 40, lineKm: 0, areaKm2: 1 };
const tenKm2Bbox = [0, 0, 0.0284, 0.0284];

describe("geometryProfile", () => {
  it("reads the stored local densities", () => {
    const profile = geometryProfile({
      dataCount: 50,
      bbox: tenKm2Bbox,
      stats: { geometryMix: { ...mix, pointsPerKm2: 3.5, areasPerKm2: 120 } },
    });
    expect(profile).toEqual({ pointsPerKm2: 3.5, areasPerKm2: 120, meanAreaKm2: 0.025 });
  });

  it("keeps a stored zero instead of falling back", () => {
    const profile = geometryProfile({
      dataCount: 50,
      bbox: tenKm2Bbox,
      stats: { geometryMix: { ...mix, pointsPerKm2: 0, areasPerKm2: 0 } },
    });
    expect(profile).toEqual({ pointsPerKm2: 0, areasPerKm2: 0, meanAreaKm2: 0.025 });
  });

  it("falls back per kind when only one density is stored", () => {
    const profile = geometryProfile({
      dataCount: 50,
      bbox: tenKm2Bbox,
      stats: { geometryMix: { ...mix, areasPerKm2: 120 } },
    });
    expect(profile.pointsPerKm2).toBeCloseTo(4 * (10 / 9.94), 1);
    expect(profile.areasPerKm2).toBe(120);
  });

  it("falls back to each kind's count over the bounding box", () => {
    const profile = geometryProfile({
      dataCount: 50,
      bbox: tenKm2Bbox,
      stats: { geometryMix: mix },
    });
    expect(profile.pointsPerKm2).toBeCloseTo(4 * (10 / 9.94), 1);
    expect(profile.areasPerKm2).toBeCloseTo(4 * (40 / 9.94), 1);
  });

  it("falls back to the total count for both kinds without a geometry mix", () => {
    const profile = geometryProfile({ dataCount: 50, bbox: tenKm2Bbox, stats: null });
    expect(profile.pointsPerKm2).toBeCloseTo(4 * (50 / 9.94), 1);
    expect(profile.areasPerKm2).toBe(profile.pointsPerKm2);
  });

  it("counts a bounding box under 1 km2 as 1 km2", () => {
    const profile = geometryProfile({
      dataCount: 3,
      bbox: [0, 0, 0, 0],
      stats: null,
    });
    expect(profile).toEqual({ pointsPerKm2: 12, areasPerKm2: 12 });
  });

  it("reads as sparse without a bounding box", () => {
    const profile = geometryProfile({ dataCount: 50, bbox: null, stats: null });
    expect(profile).toEqual({ pointsPerKm2: 0, areasPerKm2: 0 });
  });
});
