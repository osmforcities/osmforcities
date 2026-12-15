import { describe, it, expect } from "vitest";
import type { CuratedTheme } from "@/lib/curated-themes";
import { ageStep } from "@/lib/feature-age";
import { PALETTES } from "@/lib/map-palettes";
import {
  DEFAULT_STYLE_KNOBS,
  ageSortKey,
  buildDatasetLayers,
  buildLineLayer,
  buildPointLayer,
  buildPolygonLayers,
  pointLook,
  polygonOutline,
} from "../map-style";
import { SECOND_MS } from "@/lib/time";

const BAKE_S = Date.parse("2026-11-29T12:00:00Z") / SECOND_MS;

const knobs = DEFAULT_STYLE_KNOBS;
const fadedByAge = (full: number) =>
  ageStep(
    {
      recent: full * knobs.shapeFade.recent,
      medium: full * knobs.shapeFade.medium,
      older: full * knobs.shapeFade.older,
      "very-old": full * knobs.shapeFade["very-old"],
    },
    BAKE_S
  );

const boostedByAge = (radius: number) =>
  ageStep(
    {
      recent: radius + knobs.radiusBoost.recent,
      medium: radius + knobs.radiusBoost.medium,
      older: radius + knobs.radiusBoost.older,
      "very-old": radius + knobs.radiusBoost["very-old"],
    },
    BAKE_S
  );

const agePaint = { theme: null, ageClockS: BAKE_S };

const surfaceTheme: CuratedTheme = {
  field: "surface",
  colorMap: new Map([["asphalt", "#4e79a7"]]),
  topValues: [{ value: "asphalt", count: 10 }],
  otherCount: 0,
  missingCount: 2,
  presorted: false,
};
const surfacePaint = { theme: surfaceTheme, ageClockS: BAKE_S };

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
  const { paint, layout } = buildPointLayer(knobs.point.sparse, agePaint);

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
      ageStep(
        {
          recent: Math.max(halo, stroke),
          medium: stroke,
          older: stroke,
          "very-old": stroke,
        },
        BAKE_S
      );
    expect(zoomStops(paint["circle-stroke-width"])).toEqual([
      [10, ring(sparse.strokeZ10)],
      [12, ring(sparse.strokeZ12)],
      [15, ring(sparse.strokeZ15)],
    ]);
  });

  it("colors by age with a white ring, newer on top", () => {
    expect(paint["circle-color"]).toEqual(ageStep(knobs.colors, BAKE_S));
    expect(paint["circle-opacity"]).toEqual(ageStep(knobs.point.opacity, BAKE_S));
    expect(paint["circle-stroke-color"]).toBe(knobs.point.strokeColor);
    expect(layout["circle-sort-key"]).toEqual(ageSortKey(BAKE_S));
  });

  it("takes the dense look's sizes for dense points", () => {
    const dense = buildPointLayer(knobs.point.dense, agePaint).paint;
    const [z10] = zoomStops(dense["circle-radius"]);
    expect(z10).toEqual([10, boostedByAge(knobs.point.dense.radiusZ10)]);
  });
});

describe("buildPointLayer, tag view", () => {
  const { paint, layout } = buildPointLayer(knobs.point.sparse, surfacePaint);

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

describe("polygonOutline", () => {
  const sparseProfile = { pointsPerKm2: 0, areasPerKm2: 74.9 };

  it("is the dense look's thin outline, with no ring, from 75 polygons per km2", () => {
    const { dense } = knobs.polygon;
    expect(polygonOutline({ pointsPerKm2: 0, areasPerKm2: 75 })).toEqual({
      ...dense,
      ringZ10: 0,
      ringZ12: 0,
    });
  });

  it("is 70% of the point diameter, ringed like a point, under 75", () => {
    const points = knobs.point.sparse;
    const veryOld = knobs.radiusBoost["very-old"];
    const outline = polygonOutline(sparseProfile);
    expect(outline.widthZ10).toBeCloseTo(0.7 * 2 * (points.radiusZ10 + veryOld));
    expect(outline.widthZ12).toBeCloseTo(0.7 * 2 * (points.radiusZ12 + veryOld));
    expect(outline.ringZ10).toBe(points.strokeZ10);
    expect(outline.ringZ12).toBe(points.strokeZ12);
  });

  it("takes the dense look when the mean polygon is over 0.01 km2, however sparse", () => {
    const { dense } = knobs.polygon;
    expect(polygonOutline({ ...sparseProfile, meanAreaKm2: 0.45 })).toEqual({
      ...dense,
      ringZ10: 0,
      ringZ12: 0,
    });
    expect(polygonOutline({ ...sparseProfile, meanAreaKm2: 0.01 }).ringZ12).toBeGreaterThan(0);
  });

  it("follows the dataset's own point look", () => {
    const withDensePoints = polygonOutline({ ...sparseProfile, pointsPerKm2: 75 });
    expect(withDensePoints.widthZ12).toBeLessThan(polygonOutline(sparseProfile).widthZ12);
  });

  const withMarkersFrom = (cellShares: number[]) => ({
    ...sparseProfile,
    latitude: 52,
    cellOverlap: [1024, 512, 256, 128, 64, 32, 16].map(
      (size, i): [number, number] => [size, cellShares[i]]
    ),
  });

  it("draws true size under markers from their start zoom", () => {
    const outline = polygonOutline(withMarkersFrom([0.5, 0.4, 0.3, 0.2, 0.1, 0, 0]), knobs, true);
    expect(outline.separatorFromZoom).toBe(10.5);
    expect(outline.separatorToZoom).toBe(11);
  });

  it("keeps the thick outline while no marker is drawn over it", () => {
    const outline = polygonOutline(withMarkersFrom([0.5, 0.4, 0.3, 0.2, 0.1, 0, 0]));
    expect(outline.separatorFromZoom).toBe(knobs.polygon.sparse.separatorFromZoom);
  });

  it("keeps the street-zoom separator span when the dataset gets no markers", () => {
    const outline = polygonOutline(withMarkersFrom([1, 1, 1, 1, 1, 1, 1]), knobs, true);
    expect(outline.separatorFromZoom).toBe(knobs.polygon.sparse.separatorFromZoom);
  });
});

describe("buildPolygonLayers", () => {
  const sparse = polygonOutline({ pointsPerKm2: 0, areasPerKm2: 1 });
  const { separatorWidth, separatorOpacity } = knobs.polygon;

  it("outlines sparse polygons in their fill color, turning into a dark separator from z14 to z16", () => {
    const { outline } = buildPolygonLayers(sparse, agePaint);
    const ageColor = ageStep(knobs.colors, BAKE_S);
    expect(zoomStops(outline.paint["line-color"])).toEqual([
      [14, ageColor],
      [16, knobs.polygon.separatorColor],
    ]);
    expect(zoomStops(outline.paint["line-width"])).toEqual([
      [10, sparse.widthZ10],
      [12, sparse.widthZ12],
      [14, sparse.widthZ12],
      [16, separatorWidth],
    ]);
    expect(zoomStops(outline.paint["line-opacity"])).toEqual([
      [14, fadedByAge(1)],
      [16, separatorOpacity],
    ]);
    expect(outline.layout["line-join"]).toBe("round");
  });

  it("rings sparse polygons in white under the fills, gone once the separator shows", () => {
    const { ring } = buildPolygonLayers(sparse, agePaint);
    expect(ring.paint["line-color"]).toBe(knobs.point.strokeColor);
    expect(zoomStops(ring.paint["line-width"])).toEqual([
      [10, sparse.widthZ10 + 2 * sparse.ringZ10],
      [12, sparse.widthZ12 + 2 * sparse.ringZ12],
      [14, sparse.widthZ12 + 2 * sparse.ringZ12],
      [16, separatorWidth],
    ]);
    expect(zoomStops(ring.paint["line-opacity"])).toEqual([
      [14, 1],
      [16, 0],
    ]);
  });

  it("ends the thick outline at the marker start zoom with ascending stops", () => {
    const underMarkers = { ...sparse, separatorFromZoom: 10.5, separatorToZoom: 11 };
    const { outline } = buildPolygonLayers(underMarkers, agePaint);
    const fromWidth = sparse.widthZ10 + ((sparse.widthZ12 - sparse.widthZ10) * 0.5) / 2;
    expect(zoomStops(outline.paint["line-width"])).toEqual([
      [10, sparse.widthZ10],
      [10.5, fromWidth],
      [11, separatorWidth],
    ]);
  });

  it("gives dense polygons a thin outline and no ring, separator from z13 to z14", () => {
    const dense = polygonOutline({ pointsPerKm2: 0, areasPerKm2: 500 });
    const { outline, ring } = buildPolygonLayers(dense, agePaint);
    expect(zoomStops(outline.paint["line-width"])).toEqual([
      [10, 1],
      [12, 1],
      [13, 1],
      [14, separatorWidth],
    ]);
    expect(ring.paint["line-opacity"]).toBe(0);
  });

  it("fills by age in the default view, newer on top", () => {
    const { fill, outline, ring } = buildPolygonLayers(sparse, agePaint);
    expect(fill.paint).toEqual({ "fill-color": ageStep(knobs.colors, BAKE_S), "fill-opacity": fadedByAge(0.7) });
    expect(fill.layout["fill-sort-key"]).toEqual(ageSortKey(BAKE_S));
    expect(outline.layout["line-sort-key"]).toEqual(ageSortKey(BAKE_S));
    expect(ring.layout["line-sort-key"]).toEqual(ageSortKey(BAKE_S));
  });

  it("draws the same outlines in a tag view, untagged polygons hollow and below", () => {
    const { fill, outline, ring } = buildPolygonLayers(sparse, surfacePaint);
    const [, , , tagColor] = fill.paint["fill-color"] as unknown[];
    expect(fill.paint["fill-color"]).toEqual(whenMissing(PALETTES.categorical.hollowFill, tagColor));
    expect(fill.layout["fill-sort-key"]).toEqual(whenMissing(0, 1));
    expect(zoomStops(outline.paint["line-color"])).toEqual([
      [14, whenMissing(PALETTES.categorical.missingRing, tagColor)],
      [16, knobs.polygon.separatorColor],
    ]);
    expect(outline.paint["line-width"]).toEqual(
      buildPolygonLayers(sparse, agePaint).outline.paint["line-width"]
    );
    expect(outline.layout["line-sort-key"]).toEqual(whenMissing(0, 1));
    expect(ring.paint["line-color"]).toBe(PALETTES.categorical.stroke);
  });
});

describe("buildLineLayer", () => {
  it("draws 1.5, 2 and 5 px at z8, z13 and z18, newer on top", () => {
    const { paint, layout } = buildLineLayer(agePaint);
    expect(zoomStops(paint["line-width"])).toEqual([
      [8, 1.5],
      [13, 2],
      [18, 5],
    ]);
    expect(paint["line-color"]).toEqual(ageStep(knobs.colors, BAKE_S));
    expect(paint["line-opacity"]).toEqual(fadedByAge(0.9));
    expect(layout["line-sort-key"]).toEqual(ageSortKey(BAKE_S));
  });

  it("draws untagged lines in the legend's missing ring gray, below the tagged ones", () => {
    const { paint, layout } = buildLineLayer(surfacePaint);
    const [, , , tagColor] = paint["line-color"] as unknown[];
    expect(paint["line-color"]).toEqual(whenMissing(PALETTES.categorical.missingRing, tagColor));
    expect(paint["line-width"]).toEqual(buildLineLayer(agePaint).paint["line-width"]);
    expect(paint["line-opacity"]).toBe(0.9);
    expect(layout["line-sort-key"]).toEqual(whenMissing(0, 1));
  });
});

describe("buildHighlightLayers", () => {
  const { highlight } = knobs;
  const selectedOrHovered = (selected: unknown, hovered: unknown) => [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    selected,
    hovered,
  ];
  const ringOpacity = [
    "case",
    [
      "any",
      ["boolean", ["feature-state", "selected"], false],
      ["boolean", ["feature-state", "hover"], false],
    ],
    1,
    0,
  ];

  function build(theme: CuratedTheme | null) {
    const profile = { pointsPerKm2: 0, areasPerKm2: 1 };
    const { highlight, ...base } = buildDatasetLayers(profile, { theme, ageClockS: BAKE_S });
    return { ...base, outline: polygonOutline(profile), layers: highlight };
  }

  it("rings a hovered feature thin and a selected one wide, in the dark highlight color", () => {
    const { layers } = build(null);
    for (const ring of [layers.polygonRing, layers.lineRing]) {
      expect(ring.paint["line-color"]).toBe(highlight.color);
      expect(ring.paint["line-width"]).toEqual(
        selectedOrHovered(highlight.selectedWidth, highlight.hoverWidth)
      );
      expect(ring.paint["line-opacity"]).toEqual(ringOpacity);
    }
    expect(layers.pointRing.paint["circle-stroke-color"]).toBe(highlight.color);
    expect(layers.pointRing.paint["circle-stroke-width"]).toEqual(
      selectedOrHovered(highlight.selectedWidth, highlight.hoverWidth)
    );
    expect(layers.pointRing.paint["circle-stroke-opacity"]).toEqual(ringOpacity);
  });

  it("adds a white halo outside the ring of a selected feature only", () => {
    const { layers } = build(null);
    const selectedOnly = selectedOrHovered(1, 0);
    expect(layers.polygonHalo.paint["line-color"]).toBe(highlight.haloColor);
    expect(layers.polygonHalo.paint["line-opacity"]).toEqual(selectedOnly);
    expect(layers.lineHalo.paint["line-opacity"]).toEqual(selectedOnly);
    expect(layers.pointHalo.paint["circle-stroke-color"]).toBe(highlight.haloColor);
    expect(layers.pointHalo.paint["circle-stroke-opacity"]).toEqual(selectedOnly);
  });

  it("never paints over the feature's own color: ring and halo circles are hollow", () => {
    const { layers } = build(null);
    expect(layers.pointRing.paint["circle-opacity"]).toBe(0);
    expect(layers.pointHalo.paint["circle-opacity"]).toBe(0);
  });

  it("starts the point ring at the dot's edge, its white ring included, and the halo past the selected ring", () => {
    const { layers } = build(surfaceTheme);
    const { sparse } = knobs.point;
    const veryOld = knobs.radiusBoost["very-old"];
    const edge = [
      [10, sparse.radiusZ10 + veryOld + sparse.strokeZ10],
      [12, sparse.radiusZ12 + veryOld + sparse.strokeZ12],
      [15, sparse.radiusZ15 + veryOld + sparse.strokeZ15],
      [18, sparse.radiusZ18 + veryOld + sparse.strokeZ15],
    ];
    expect(zoomStops(layers.pointRing.paint["circle-radius"])).toEqual(edge);
    expect(zoomStops(layers.pointHalo.paint["circle-radius"])).toEqual(
      edge.map(([zoom, radius]) => [zoom, radius + highlight.selectedWidth])
    );
  });

  it("sizes the point ring per age in the default view", () => {
    const { layers } = build(null);
    const { sparse } = knobs.point;
    const [[, z10]] = zoomStops(layers.pointRing.paint["circle-radius"]);
    const edgeOf = (boost: number, stroke: number) =>
      sparse.radiusZ10 + boost + stroke;
    expect(z10).toEqual(
      ageStep(
        {
          recent: edgeOf(knobs.radiusBoost.recent, Math.max(knobs.recent.haloWidth, sparse.strokeZ10)),
          medium: edgeOf(knobs.radiusBoost.medium, sparse.strokeZ10),
          older: edgeOf(knobs.radiusBoost.older, sparse.strokeZ10),
          "very-old": edgeOf(knobs.radiusBoost["very-old"], sparse.strokeZ10),
        },
        BAKE_S
      )
    );
  });

  it("wraps a polygon's outline at every zoom, so a dot-sized polygon gets a round ring", () => {
    const { layers, outline } = build(null);
    const { selectedWidth } = highlight;
    const { separatorWidth } = knobs.polygon;
    expect(zoomStops(layers.polygonRing.paint["line-gap-width"])).toEqual([
      [10, outline.widthZ10],
      [12, outline.widthZ12],
      [14, outline.widthZ12],
      [16, separatorWidth],
    ]);
    expect(zoomStops(layers.polygonHalo.paint["line-gap-width"])).toEqual([
      [10, outline.widthZ10 + 2 * selectedWidth],
      [12, outline.widthZ12 + 2 * selectedWidth],
      [14, outline.widthZ12 + 2 * selectedWidth],
      [16, separatorWidth + 2 * selectedWidth],
    ]);
  });

  it("redraws only a selected polygon's fill opaque on top, hiding the inner side of its ring", () => {
    const { layers, polygon } = build(surfaceTheme);
    const fill = layers.selectedPolygonOnTop;
    expect(fill.paint["fill-color"]).toEqual(polygon.fill.paint["fill-color"]);
    expect(fill.paint["fill-opacity"]).toEqual(selectedOrHovered(1, 0));
    expect(fill.layout).toBe(polygon.fill.layout);
    const outline = layers.highlightedPolygonOutlineOnTop;
    expect(outline.paint["line-color"]).toEqual(polygon.outline.paint["line-color"]);
    expect(outline.paint["line-width"]).toEqual(polygon.outline.paint["line-width"]);
    expect(outline.paint["line-opacity"]).toEqual(ringOpacity);
    expect(outline.layout).toBe(polygon.outline.layout);
  });

  it("wraps lines around their own width, the halo past the selected ring", () => {
    const { layers, line } = build(null);
    expect(layers.lineRing.paint["line-gap-width"]).toEqual(line.paint["line-width"]);
    expect(zoomStops(layers.lineHalo.paint["line-gap-width"])).toEqual([
      [8, knobs.line.widthZ8 + 2 * highlight.selectedWidth],
      [13, knobs.line.widthZ13 + 2 * highlight.selectedWidth],
      [18, knobs.line.widthZ18 + 2 * highlight.selectedWidth],
    ]);
  });

  it("redraws a selected dot in its own color and opacity above its neighbors", () => {
    const { layers, point } = build(null);
    const onTop = layers.selectedPointOnTop.paint;
    expect(onTop["circle-color"]).toEqual(point.paint["circle-color"]);
    expect(onTop["circle-radius"]).toEqual(point.paint["circle-radius"]);
    expect(onTop["circle-opacity"]).toEqual(
      selectedOrHovered(point.paint["circle-opacity"], 0)
    );
  });

  it("shares each ringed layer's layout, so the rings follow the same draw order", () => {
    const { layers, polygon, line, point } = build(surfaceTheme);
    expect(layers.polygonRing.layout).toBe(polygon.outline.layout);
    expect(layers.polygonHalo.layout).toBe(polygon.outline.layout);
    expect(layers.selectedPolygonOnTop.layout).toBe(polygon.fill.layout);
    expect(layers.lineRing.layout).toBe(line.layout);
    expect(layers.pointRing.layout).toBe(point.layout);
    expect(layers.selectedPointOnTop.layout).toBe(point.layout);
  });
});
