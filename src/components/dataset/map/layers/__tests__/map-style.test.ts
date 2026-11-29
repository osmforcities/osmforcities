import { describe, it, expect, vi } from "vitest";
import type { CuratedTheme } from "@/lib/curated-themes";
import { ageStep } from "@/lib/feature-age";
import { PALETTES } from "@/lib/map-palettes";
import {
  AGE_SORT_KEY,
  DEFAULT_STYLE_KNOBS,
  buildPointLayer,
  pointLook,
} from "../map-style";

// ageStep reads the clock: freeze it so expected and built expressions match
vi.useFakeTimers({ now: new Date("2026-11-29T12:00:00Z") });

const knobs = DEFAULT_STYLE_KNOBS;

const boostedByAge = (radius: number) =>
  ageStep({
    recent: radius + knobs.radiusBoost.recent,
    medium: radius + knobs.radiusBoost.medium,
    older: radius + knobs.radiusBoost.older,
    "very-old": radius + knobs.radiusBoost["very-old"],
  });

const surfaceTheme: CuratedTheme = {
  field: "surface",
  colorMap: new Map([["asphalt", "#4e79a7"]]),
  topValues: [{ value: "asphalt", count: 10 }],
  otherCount: 0,
  missingCount: 2,
  presorted: false,
};

const whenMissing = (missing: unknown, present: unknown) => [
  "case",
  ["!", ["has", "surface"]],
  missing,
  present,
];

function zoomStops(curve: unknown) {
  const [, , , ...stops] = curve as unknown[];
  const pairs: [number, unknown][] = [];
  for (let i = 0; i < stops.length; i += 2) {
    pairs.push([stops[i] as number, stops[i + 1]]);
  }
  return pairs;
}

describe("pointLook", () => {
  it("is sparse under 75 points per km2 of local density and dense from 75", () => {
    expect(pointLook(74.9)).toBe(knobs.point.sparse);
    expect(pointLook(75)).toBe(knobs.point.dense);
    expect(pointLook(0)).toBe(knobs.point.sparse);
  });

  it("draws sparse points larger than dense ones at city zoom", () => {
    const { sparse, dense } = knobs.point;
    expect(sparse.radiusZ10).toBeGreaterThan(dense.radiusZ10);
    expect(sparse.radiusZ12).toBeGreaterThan(dense.radiusZ12);
  });

  it("grows both looks with zoom", () => {
    for (const look of [knobs.point.sparse, knobs.point.dense]) {
      expect(look.radiusZ12).toBeGreaterThanOrEqual(look.radiusZ10);
      expect(look.radiusZ15).toBeGreaterThan(look.radiusZ12);
      expect(look.radiusZ18).toBeGreaterThan(look.radiusZ15);
    }
  });
});

describe("buildPointLayer, default view", () => {
  const { paint, layout } = buildPointLayer(knobs.point.sparse, null);

  it("sizes each age by the look plus its boost, from z10", () => {
    const { sparse } = knobs.point;
    expect(zoomStops(paint["circle-radius"])).toEqual([
      [10, boostedByAge(sparse.radiusZ10)],
      [12, boostedByAge(sparse.radiusZ12)],
      [15, boostedByAge(sparse.radiusZ15)],
      [18, boostedByAge(sparse.radiusZ18)],
    ]);
  });

  it("keeps the recent halo over the look's ring", () => {
    const { sparse } = knobs.point;
    const halo = knobs.recent.haloWidth;
    const ring = (stroke: number) =>
      ageStep({
        recent: Math.max(halo, stroke),
        medium: stroke,
        older: stroke,
        "very-old": stroke,
      });
    expect(zoomStops(paint["circle-stroke-width"])).toEqual([
      [10, ring(sparse.strokeZ10)],
      [12, ring(sparse.strokeZ12)],
      [15, ring(sparse.strokeZ15)],
    ]);
  });

  it("colors by age with a white ring, newer on top", () => {
    expect(paint["circle-color"]).toEqual(ageStep(knobs.colors));
    expect(paint["circle-opacity"]).toEqual(ageStep(knobs.point.opacity));
    expect(paint["circle-stroke-color"]).toBe(knobs.point.strokeColor);
    expect(layout["circle-sort-key"]).toEqual(AGE_SORT_KEY);
  });

  it("takes the dense look's sizes for dense points", () => {
    const dense = buildPointLayer(knobs.point.dense, null).paint;
    const [z10] = zoomStops(dense["circle-radius"]);
    expect(z10).toEqual([10, boostedByAge(knobs.point.dense.radiusZ10)]);
  });
});

describe("buildPointLayer, tag view", () => {
  const { paint, layout } = buildPointLayer(knobs.point.sparse, surfaceTheme);

  it("sizes every point as the default view's majority (very old)", () => {
    const { sparse } = knobs.point;
    const veryOld = knobs.radiusBoost["very-old"];
    expect(zoomStops(paint["circle-radius"])).toEqual([
      [10, sparse.radiusZ10 + veryOld],
      [12, sparse.radiusZ12 + veryOld],
      [15, sparse.radiusZ15 + veryOld],
      [18, sparse.radiusZ18 + veryOld],
    ]);
    expect(zoomStops(paint["circle-stroke-width"])).toEqual([
      [10, sparse.strokeZ10],
      [12, sparse.strokeZ12],
      [15, sparse.strokeZ15],
    ]);
  });

  it("draws untagged points hollow, below the tagged ones", () => {
    const [, , , tagColor] = paint["circle-color"] as unknown[];
    expect(paint["circle-color"]).toEqual(whenMissing(PALETTES.categorical.hollowFill, tagColor));
    expect(paint["circle-stroke-color"]).toEqual(
      whenMissing(PALETTES.categorical.missingRing, PALETTES.categorical.stroke)
    );
    expect(paint["circle-opacity"]).toBe(1);
    expect(layout["circle-sort-key"]).toEqual(whenMissing(0, 1));
  });
});
