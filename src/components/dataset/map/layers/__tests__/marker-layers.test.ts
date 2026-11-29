import { describe, expect, it, vi } from "vitest";
import type { CuratedTheme } from "@/lib/curated-themes";
import { ageStep } from "@/lib/feature-age";
import { PALETTES } from "@/lib/map-palettes";
import {
  DEFAULT_STYLE_KNOBS,
  MARKER_RING_IMAGE,
  buildMarkerLayers,
  hollowMarkerImageName,
  markerDiscColors,
  markerGlyphColor,
  markerImageName,
} from "../map-style";
import { INTERACTIVE_LAYER_IDS, MARKER_LAYERS } from "../layer-ids";

vi.useFakeTimers({ now: new Date("2026-11-29T12:00:00Z") });

const { colors } = DEFAULT_STYLE_KNOBS;

const levelTheme: CuratedTheme = {
  field: "isced:level",
  colorMap: new Map([
    ["0", "#f28e2b"],
    ["1", "#4e79a7"],
  ]),
  topValues: [],
  otherCount: 0,
  missingCount: 0,
  presorted: false,
};

describe("buildMarkerLayers", () => {
  it("shows markers from the start zoom, fading in over half a zoom", () => {
    const { marker, markerRing } = buildMarkerLayers(13.1, "bus-stops", null);
    expect(marker.minzoom).toBeCloseTo(12.6);
    expect(markerRing.minzoom).toBeCloseTo(12.6);
    expect(marker.paint["icon-opacity"]).toEqual([
      "interpolate", ["linear"], ["zoom"], 12.6, 0, 13.1, 1,
    ]);
  });

  it("keeps every marker, overlapping ones included", () => {
    const { marker } = buildMarkerLayers(11, "schools", null);
    expect(marker.layout["icon-allow-overlap"]).toBe(true);
    expect(marker.layout["icon-ignore-placement"]).toBe(true);
  });

  it("picks the image of the feature's age color, newer on top", () => {
    const { marker } = buildMarkerLayers(11, "schools", null);
    expect(marker.layout["icon-image"]).toEqual(
      ageStep({
        recent: markerImageName("schools", colors.recent),
        medium: markerImageName("schools", colors.medium),
        older: markerImageName("schools", colors.older),
        "very-old": markerImageName("schools", colors["very-old"]),
      })
    );
  });

  it("picks the image of the tag value's color, hollow without the tag", () => {
    const { marker } = buildMarkerLayers(11, "schools", levelTheme);
    expect(marker.layout["icon-image"]).toEqual([
      "case",
      ["!", ["has", "isced:level"]],
      hollowMarkerImageName("schools"),
      [
        "match",
        ["downcase", ["to-string", ["get", "isced:level"]]],
        "0", markerImageName("schools", "#f28e2b"),
        "1", markerImageName("schools", "#4e79a7"),
        markerImageName("schools", PALETTES.categorical.other),
      ],
    ]);
  });

  it("rings only the hovered or selected marker", () => {
    const { markerRing } = buildMarkerLayers(11, "schools", null);
    expect(markerRing.layout["icon-image"]).toBe(MARKER_RING_IMAGE);
    expect(markerRing.paint["icon-opacity"]).toEqual([
      "case",
      ["boolean", ["feature-state", "selected"], false],
      1,
      ["case", ["boolean", ["feature-state", "hover"], false], 0.55, 0],
    ]);
  });
});

describe("marker images", () => {
  it("names images per template, so a template switch never shows a stale icon", () => {
    expect(markerImageName("schools", "#4e79a7")).not.toBe(
      markerImageName("hospitals", "#4e79a7")
    );
    expect(hollowMarkerImageName("schools")).not.toBe(hollowMarkerImageName("hospitals"));
  });

  it("draws one image per disc color of the view", () => {
    expect(markerDiscColors(null)).toEqual(Object.values(colors));
    expect(markerDiscColors(levelTheme)).toEqual([
      "#f28e2b",
      "#4e79a7",
      PALETTES.categorical.other,
    ]);
  });

  it("puts a dark icon on light discs and a white one on dark discs", () => {
    expect(markerGlyphColor(colors["very-old"])).toBe(DEFAULT_STYLE_KNOBS.highlight.color);
    expect(markerGlyphColor(colors.recent)).toBe("#ffffff");
  });
});

describe("marker layer ids", () => {
  it("makes markers hoverable and clickable, rings not", () => {
    for (const { key, id } of MARKER_LAYERS) {
      expect(INTERACTIVE_LAYER_IDS.includes(id)).toBe(key === "marker");
    }
  });
});
