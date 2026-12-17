import { describe, expect, it } from "vitest";
import type { CuratedTheme } from "@/lib/curated-themes";
import { ageStep } from "@/lib/feature-age";
import { PALETTES } from "@/lib/map-palettes";
import {
  DEFAULT_STYLE_KNOBS,
  MARKER_HOVER_RING_IMAGE,
  MARKER_RING_IMAGE,
  buildMarkerLayers,
  hollowMarkerImageName,
  markerDiscColors,
  markerGlyphColor,
  markerImageName,
} from "../map-style";
import { INTERACTIVE_LAYER_IDS, MARKER_LAYERS } from "../layer-ids";
import { SECOND_MS } from "@/lib/time";

const BAKE_S = Date.parse("2026-11-29T12:00:00Z") / SECOND_MS;
const agePaint = { theme: null, ageClockS: BAKE_S };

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
  it("shows every marker from the start zoom at once, no fade over the dots", () => {
    const layers = buildMarkerLayers(13.1, "bus-stops", agePaint);
    for (const layer of Object.values(layers)) expect(layer.minzoom).toBe(13.1);
    expect(layers.marker.paint["icon-opacity"]).toBeUndefined();
  });

  it("keeps every marker, overlapping ones included", () => {
    const { marker } = buildMarkerLayers(11, "schools", agePaint);
    expect(marker.layout["icon-allow-overlap"]).toBe(true);
    expect(marker.layout["icon-ignore-placement"]).toBe(true);
  });

  it("picks the image of the feature's age color, newer on top", () => {
    const { marker } = buildMarkerLayers(11, "schools", agePaint);
    expect(marker.layout["icon-image"]).toEqual(
      ageStep({
        recent: markerImageName("schools", colors.recent),
        medium: markerImageName("schools", colors.medium),
        older: markerImageName("schools", colors.older),
        "very-old": markerImageName("schools", colors["very-old"]),
      }, BAKE_S)
    );
  });

  it("picks the image of the tag value's color, hollow without the tag", () => {
    const { marker } = buildMarkerLayers(11, "schools", { theme: levelTheme, ageClockS: BAKE_S });
    expect(marker.layout["icon-image"]).toEqual([
      "case",
      ["!", ["has", "isced:level"]],
      hollowMarkerImageName("schools"),
      [
        "match",
        expect.anything(),
        "0", markerImageName("schools", "#f28e2b"),
        "1", markerImageName("schools", "#4e79a7"),
        markerImageName("schools", PALETTES.categorical.other),
      ],
    ]);
  });

  it("rings a hovered marker thin and a selected one with a halo", () => {
    const { markerHoverRing, markerRing } = buildMarkerLayers(11, "schools", agePaint);
    const selected = ["boolean", ["feature-state", "selected"], false];
    const hovered = ["boolean", ["feature-state", "hover"], false];
    expect(markerHoverRing.layout["icon-image"]).toBe(MARKER_HOVER_RING_IMAGE);
    expect(markerHoverRing.paint["icon-opacity"]).toEqual([
      "case", selected, 0, ["case", hovered, 1, 0],
    ]);
    expect(markerRing.layout["icon-image"]).toBe(MARKER_RING_IMAGE);
    expect(markerRing.paint["icon-opacity"]).toEqual(["case", selected, 1, 0]);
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
    expect(markerGlyphColor(PALETTES.categorical.other)).toBe(DEFAULT_STYLE_KNOBS.highlight.color);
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
