import {
  AGE_CATEGORY_ORDER,
  ageStep,
  type AgeCategory,
  type AgeCategoryValues,
} from "@/lib/feature-age";
import {
  buildCuratedColorExpression,
  buildCuratedValueExpression,
  whenTagMissing,
  type CuratedTheme,
} from "@/lib/curated-themes";
import type { PaintSource } from "@/lib/map-legend";
import type { CellOverlap, GeometryProfile } from "@/lib/geometry-profile";
import { PALETTES } from "@/lib/map-palettes";
import type { HighlightLayerKey } from "./layer-ids";

export type AgeCategoryColors = AgeCategoryValues<string>;

// Loose typing: the builders emit expression arrays that MapLibre's strict literal types reject
type LayerStyle = {
  paint: Record<string, unknown>;
  layout: Record<string, unknown>;
  minzoom?: number;
};

export type PointLook = {
  radiusZ10: number;
  radiusZ12: number;
  radiusZ15: number;
  radiusZ18: number;
  strokeZ10: number;
  strokeZ12: number;
  strokeZ15: number;
};

type SeparatorSpan = {
  separatorFromZoom: number;
  separatorToZoom: number;
};

export type SparsePolygonLook = SeparatorSpan & {
  pointDiameterShare: number;
};

type CityZoomWidths = {
  widthZ10: number;
  widthZ12: number;
};

export type DensePolygonLook = SeparatorSpan & CityZoomWidths;

export type PolygonOutline = SeparatorSpan &
  CityZoomWidths & {
    ringZ10: number;
    ringZ12: number;
  };

// Every tunable style value lives here so the dev style-tuning panel and the
// baked defaults share a single source of truth. The panel rebuilds
// expressions from an edited copy of these knobs and applies them live with
// setPaintProperty; tuned values get pasted back into DEFAULT_STYLE_KNOBS.
export type MapStyleKnobs = {
  // Exponential interpolation base; 1.5 approximates ground scaling (true
  // scale doubles per zoom, base 2 gets comically fat at z18)
  base: number;
  // Translucent white wash over the basemap so data layers stay the most
  // saturated thing on screen (ciclomapa-style figure/ground)
  basemapWashOpacity: number;
  colors: AgeCategoryColors;
  point: {
    denseFrom: number;
    sparse: PointLook;
    dense: PointLook;
    // Per-age-category circle opacity; fading the very-old majority is
    // another lever besides color to make recent edits pop
    opacity: AgeCategoryValues<number>;
    strokeColor: string;
  };
  // Per-category radius boost added on top of the shared zoom curve. Recent
  // edits are a tiny minority; without emphasis they drown in the very-old
  // majority, so recent defaults to a positive boost.
  radiusBoost: AgeCategoryValues<number>;
  // Lines and fills keep one width, so in the age view opacity alone lets recent edits stand out
  shapeFade: AgeCategoryValues<number>;
  // Halo keeps a visible stroke on recent points even at low zoom where
  // other points have none
  recent: {
    haloWidth: number;
  };
  line: { widthZ8: number; widthZ13: number; widthZ18: number };
  polygon: {
    denseFrom: number;
    // Above this mean size the shapes show on their own: canals and lagoons bloat under a dot-sized outline
    sparseMaxMeanKm2: number;
    // Outlined and ringed like this dataset's points, so a subpixel pool reads as a dot
    sparse: SparsePolygonLook;
    // A thin outline: the footprints read as a texture
    dense: DensePolygonLook;
    // Street zoom: a translucent dark hairline keeps touching footprints apart
    separatorColor: string;
    separatorWidth: number;
    separatorOpacity: number;
  };
  // Dark plus a white halo is the one pair absent from every data palette
  highlight: {
    color: string;
    haloColor: string;
    selectedWidth: number;
    hoverWidth: number;
    haloWidth: number;
  };
  marker: {
    maxCrowdedShare: number;
    earliestZoom: number;
    latestZoom: number;
    // Where polygons are the main kind: areas this large on average read as shapes already (parks)
    largeAreaM2: number;
    radius: number;
    ringWidth: number;
    padding: number;
    glyphSize: number;
  };
  boundary: { color: string; width: number; opacity: number };
};

export const DEFAULT_STYLE_KNOBS: MapStyleKnobs = {
  base: 1.5,
  basemapWashOpacity: 0.1,
  // Warm recent edits over a gray majority; checked in map-palettes.test.ts
  colors: {
    recent: "#9f2500",
    medium: "#ae7210",
    older: "#5e83af",
    "very-old": "#79818e",
  },
  point: {
    denseFrom: 75,
    sparse: {
      radiusZ10: 2.5,
      radiusZ12: 2.5,
      radiusZ15: 4,
      radiusZ18: 6,
      strokeZ10: 0.5,
      strokeZ12: 1.25,
      strokeZ15: 1.5,
    },
    dense: {
      radiusZ10: 1,
      radiusZ12: 1.25,
      radiusZ15: 4,
      radiusZ18: 6,
      strokeZ10: 0.25,
      strokeZ12: 0.5,
      strokeZ15: 1.5,
    },
    // Full opacity: dots are tiny at low zoom, any transparency washes
    // them into the basemap
    opacity: { recent: 1, medium: 1, older: 1, "very-old": 1 },
    strokeColor: "#ffffff",
  },
  // Graduated boosts: newer categories are progressively larger, so size
  // reinforces the color ramp
  radiusBoost: {
    recent: 2,
    medium: 1.5,
    older: 1,
    "very-old": 0.5,
  },
  shapeFade: { recent: 1, medium: 1, older: 0.55, "very-old": 0.35 },
  recent: {
    haloWidth: 1.5,
  },
  line: { widthZ8: 1.5, widthZ13: 2, widthZ18: 5 },
  polygon: {
    denseFrom: 75,
    sparseMaxMeanKm2: 0.01,
    // Under a full diameter: a full one turns schools and parks into blobs
    sparse: { pointDiameterShare: 0.7, separatorFromZoom: 14, separatorToZoom: 16 },
    dense: { widthZ10: 1, widthZ12: 1, separatorFromZoom: 13, separatorToZoom: 14 },
    separatorColor: "#000000",
    separatorWidth: 0.5,
    separatorOpacity: 0.3,
  },
  highlight: {
    color: "#111827",
    haloColor: "#ffffff",
    selectedWidth: 2,
    hoverWidth: 1,
    haloWidth: 1,
  },
  marker: {
    // High on purpose: touching markers still read one by one, so sparse datasets get icons at city zoom
    maxCrowdedShare: 0.75,
    earliestZoom: 11,
    latestZoom: 14,
    largeAreaM2: 20_000,
    radius: 10,
    ringWidth: 1.5,
    padding: 2,
    glyphSize: 13,
  },
  // Administrative boundary: brand olive (design token olive-500) so it
  // reads as chrome, not data; the old #0b4ad8 blue collided with the
  // teal/blue-green data ramps
  boundary: { color: "#57814c", width: 2, opacity: 0.7 },
};

export const AGE_COLORS = DEFAULT_STYLE_KNOBS.colors;

const AGE_LABEL_KEYS = {
  recent: "recentChanges",
  medium: "mediumChanges",
  older: "olderChanges",
  "very-old": "veryOldChanges",
} as const;

export function ageLegendRow(
  category: AgeCategory,
  translate: (key: (typeof AGE_LABEL_KEYS)[AgeCategory]) => string
) {
  return {
    id: category,
    label: translate(AGE_LABEL_KEYS[category]),
    color: AGE_COLORS[category],
  };
}

// Draw order within a layer: strictly newer above older, so recent never
// hides under the very-old majority and very-old never covers older
export function ageSortKey(clockS: number | null) {
  return ageStep({ recent: 3, medium: 2, older: 1, "very-old": 0 }, clockS);
}

type ZoomStop = [zoom: number, value: unknown];

function zoomCurve(interpolation: unknown[], stops: ZoomStop[]) {
  return ["interpolate", interpolation, ["zoom"], ...stops.flat()];
}

function whenUntagged(
  curatedTheme: CuratedTheme | null,
  missing: unknown,
  present: unknown
) {
  return curatedTheme ? whenTagMissing(curatedTheme, missing, present) : present;
}

function untaggedBelow(curatedTheme: CuratedTheme) {
  return whenTagMissing(curatedTheme, 0, 1);
}

function featureColor({ theme, ageClockS }: PaintSource, knobs: MapStyleKnobs) {
  return theme ? buildCuratedColorExpression(theme) : ageStep(knobs.colors, ageClockS);
}

function fadedByAge({ theme, ageClockS }: PaintSource, knobs: MapStyleKnobs, full: number) {
  return theme
    ? full
    : ageStep(mapAgeValues(knobs.shapeFade, (fade) => full * fade), ageClockS);
}

function lineWidth(knobs: MapStyleKnobs, grow = 0) {
  return zoomCurve(
    ["exponential", knobs.base],
    [
      [8, knobs.line.widthZ8 + grow],
      [13, knobs.line.widthZ13 + grow],
      [18, knobs.line.widthZ18 + grow],
    ]
  );
}

export function buildLineLayer(
  paint: PaintSource,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): LayerStyle {
  const { theme } = paint;
  return {
    paint: {
      "line-color": whenUntagged(
        theme,
        PALETTES.categorical.missingRing,
        featureColor(paint, knobs)
      ),
      "line-width": lineWidth(knobs),
      "line-opacity": fadedByAge(paint, knobs, 0.9),
    },
    layout: {
      "line-sort-key": theme ? untaggedBelow(theme) : ageSortKey(paint.ageClockS),
    },
  };
}

export function hasDensePolygonLook(
  profile: GeometryProfile,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
) {
  const { denseFrom, sparseMaxMeanKm2 } = knobs.polygon;
  return (
    profile.areasPerKm2 >= denseFrom ||
    (profile.meanAreaKm2 ?? 0) > sparseMaxMeanKm2
  );
}

// The thick outline thins into the true shape over this span, ending where markers show
const TRUE_SIZE_HANDOFF_ZOOMS = 0.5;

export function polygonOutline(
  profile: GeometryProfile,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS,
  markersShown = false
): PolygonOutline {
  const { polygon } = knobs;
  if (hasDensePolygonLook(profile, knobs)) {
    return { ...polygon.dense, ringZ10: 0, ringZ12: 0 };
  }
  const points = pointLook(profile.pointsPerKm2, knobs);
  const { pointDiameterShare, ...sparseSpan } = polygon.sparse;
  // Once markers show, the polygon under each one draws at its true size instead of sticking out around it
  const startZoom = markersShown ? markerStartZoom(profile, knobs) : null;
  const span =
    startZoom !== null && startZoom < sparseSpan.separatorToZoom
      ? { separatorFromZoom: startZoom - TRUE_SIZE_HANDOFF_ZOOMS, separatorToZoom: startZoom }
      : sparseSpan;
  const width = (radius: number) =>
    2 * (radius + knobs.radiusBoost["very-old"]) * pointDiameterShare;
  return {
    ...span,
    widthZ10: width(points.radiusZ10),
    widthZ12: width(points.radiusZ12),
    ringZ10: points.strokeZ10,
    ringZ12: points.strokeZ12,
  };
}

// Stops must ascend, whatever the Tune panel's to-zoom slider says
function separatorSpan(span: SeparatorSpan) {
  const from = span.separatorFromZoom;
  return { from, to: Math.max(span.separatorToZoom, from + 0.5) };
}

function outlineWidths(
  { widthZ10, widthZ12 }: CityZoomWidths,
  { from, to }: { from: number; to: number },
  separatorWidth: number
): [zoom: number, width: number][] {
  if (from > 12) {
    return [
      [10, widthZ10],
      [12, widthZ12],
      [from, widthZ12],
      [to, separatorWidth],
    ];
  }
  const fromWidth = widthZ10 + ((widthZ12 - widthZ10) * Math.max(from - 10, 0)) / 2;
  return from > 10
    ? [[10, widthZ10], [from, fromWidth], [to, separatorWidth]]
    : [[from, fromWidth], [to, separatorWidth]];
}

export function buildPolygonLayers(
  outline: PolygonOutline,
  paint: PaintSource,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): Record<"ring" | "fill" | "outline", LayerStyle> {
  const { categorical } = PALETTES;
  const span = separatorSpan(outline);
  const { from, to } = span;
  const { separatorColor, separatorWidth, separatorOpacity } = knobs.polygon;
  const { theme } = paint;
  const color = featureColor(paint, knobs);
  const sortKey = theme ? untaggedBelow(theme) : ageSortKey(paint.ageClockS);
  // Round joins turn the thick outline of a subpixel footprint into a dot
  const outlineLayout = { "line-join": "round", "line-sort-key": sortKey };
  const hasRing = outline.ringZ10 > 0 || outline.ringZ12 > 0;
  return {
    // Drawn below the fills, so it shows only outside each shape
    ring: {
      paint: {
        "line-color": theme ? categorical.stroke : knobs.point.strokeColor,
        "line-width": zoomCurve(
          ["linear"],
          outlineWidths(
            {
              widthZ10: outline.widthZ10 + 2 * outline.ringZ10,
              widthZ12: outline.widthZ12 + 2 * outline.ringZ12,
            },
            span,
            separatorWidth
          )
        ),
        "line-opacity": hasRing
          ? zoomCurve(["linear"], [[from, 1], [to, 0]])
          : 0,
      },
      layout: outlineLayout,
    },
    fill: {
      paint: {
        "fill-color": whenUntagged(theme, categorical.hollowFill, color),
        "fill-opacity": fadedByAge(paint, knobs, 0.7),
      },
      layout: { "fill-sort-key": sortKey },
    },
    // A white outline eats small footprints at city zoom, so it takes the fill's color there
    outline: {
      paint: {
        "line-color": zoomCurve(
          ["linear"],
          [
            [from, whenUntagged(theme, categorical.missingRing, color)],
            [to, separatorColor],
          ]
        ),
        "line-width": zoomCurve(
          ["linear"],
          outlineWidths(outline, span, separatorWidth)
        ),
        "line-opacity": zoomCurve(
          ["linear"],
          [
            [from, fadedByAge(paint, knobs, 1)],
            [to, separatorOpacity],
          ]
        ),
      },
      layout: outlineLayout,
    },
  };
}

export function pointLook(
  pointsPerKm2: number,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): PointLook {
  return pointsPerKm2 >= knobs.point.denseFrom
    ? knobs.point.dense
    : knobs.point.sparse;
}

type PointSize = (category: AgeCategory) => number;

function pointSizes(look: PointLook, knobs: MapStyleKnobs) {
  const radius = (r: number): PointSize => (category) =>
    r + knobs.radiusBoost[category];
  const stroke = (s: number): PointSize => (category) =>
    category === "recent" ? Math.max(knobs.recent.haloWidth, s) : s;
  const edge = (r: number, s: number): PointSize => (category) =>
    radius(r)(category) + stroke(s)(category);
  return {
    radius: [
      [10, radius(look.radiusZ10)],
      [12, radius(look.radiusZ12)],
      [15, radius(look.radiusZ15)],
      [18, radius(look.radiusZ18)],
    ],
    stroke: [
      [10, stroke(look.strokeZ10)],
      [12, stroke(look.strokeZ12)],
      [15, stroke(look.strokeZ15)],
    ],
    edge: [
      [10, edge(look.radiusZ10, look.strokeZ10)],
      [12, edge(look.radiusZ12, look.strokeZ12)],
      [15, edge(look.radiusZ15, look.strokeZ15)],
      [18, edge(look.radiusZ18, look.strokeZ15)],
    ],
  } satisfies Record<string, [zoom: number, size: PointSize][]>;
}

// A tag view sizes every dot as the default view's majority, so only colors change
function byAge({ theme, ageClockS }: PaintSource, size: PointSize) {
  if (theme) return size("very-old");
  return ageStep(
    {
      recent: size("recent"),
      medium: size("medium"),
      older: size("older"),
      "very-old": size("very-old"),
    },
    ageClockS
  );
}

function pointCurve(
  stops: [zoom: number, size: PointSize][],
  paint: PaintSource,
  knobs: MapStyleKnobs,
  grow = 0
) {
  return zoomCurve(
    ["exponential", knobs.base],
    stops.map(([zoom, size]) => [
      zoom,
      byAge(paint, (category) => size(category) + grow),
    ])
  );
}

export function buildPointLayer(
  look: PointLook,
  paint: PaintSource,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): LayerStyle {
  const sizes = pointSizes(look, knobs);
  const size = {
    "circle-radius": pointCurve(sizes.radius, paint, knobs),
    "circle-stroke-width": pointCurve(sizes.stroke, paint, knobs),
  };
  const { theme, ageClockS } = paint;
  if (!theme) {
    return {
      paint: {
        ...size,
        "circle-color": ageStep(knobs.colors, ageClockS),
        "circle-opacity": ageStep(knobs.point.opacity, ageClockS),
        "circle-stroke-color": knobs.point.strokeColor,
      },
      layout: { "circle-sort-key": ageSortKey(ageClockS) },
    };
  }
  const { categorical } = PALETTES;
  return {
    paint: {
      ...size,
      "circle-color": whenTagMissing(
        theme,
        categorical.hollowFill,
        buildCuratedColorExpression(theme)
      ),
      "circle-opacity": 1,
      "circle-stroke-color": whenTagMissing(
        theme,
        categorical.missingRing,
        categorical.stroke
      ),
    },
    layout: { "circle-sort-key": untaggedBelow(theme) },
  };
}

const SELECTED = ["boolean", ["feature-state", "selected"], false];
const HOVERED = ["boolean", ["feature-state", "hover"], false];

function whenSelected(selected: unknown, otherwise: unknown) {
  return ["case", SELECTED, selected, otherwise];
}

function buildHighlightLayers(
  base: {
    polygonFill: LayerStyle;
    polygonOutline: LayerStyle;
    line: LayerStyle;
    point: LayerStyle;
  },
  outline: PolygonOutline,
  look: PointLook,
  paint: PaintSource,
  knobs: MapStyleKnobs
): Record<HighlightLayerKey, LayerStyle> {
  const { color, haloColor, selectedWidth, hoverWidth, haloWidth } =
    knobs.highlight;
  const ringWidth = whenSelected(selectedWidth, hoverWidth);
  const ringOpacity = ["case", ["any", SELECTED, HOVERED], 1, 0];
  const haloOpacity = whenSelected(1, 0);
  const edge = pointSizes(look, knobs).edge;
  const outlineStops = outlineWidths(
    outline,
    separatorSpan(outline),
    knobs.polygon.separatorWidth
  );
  const polygonCasing = (grow: number) =>
    zoomCurve(
      ["linear"],
      outlineStops.map(([zoom, width]) => [zoom, width + grow])
    );
  return {
    polygonHalo: {
      paint: {
        "line-gap-width": polygonCasing(2 * selectedWidth),
        "line-width": haloWidth,
        "line-color": haloColor,
        "line-opacity": haloOpacity,
      },
      layout: base.polygonOutline.layout,
    },
    polygonRing: {
      paint: {
        "line-gap-width": polygonCasing(0),
        "line-width": ringWidth,
        "line-color": color,
        "line-opacity": ringOpacity,
      },
      layout: base.polygonOutline.layout,
    },
    // A casing closes into a ring around a dot-sized polygon; on a larger one these hide its inner side
    selectedPolygonOnTop: {
      paint: {
        "fill-color": base.polygonFill.paint["fill-color"],
        "fill-opacity": whenSelected(1, 0),
      },
      layout: base.polygonFill.layout,
    },
    highlightedPolygonOutlineOnTop: {
      paint: {
        ...base.polygonOutline.paint,
        "line-opacity": ringOpacity,
      },
      layout: base.polygonOutline.layout,
    },
    lineHalo: {
      paint: {
        "line-gap-width": lineWidth(knobs, 2 * selectedWidth),
        "line-width": haloWidth,
        "line-color": haloColor,
        "line-opacity": haloOpacity,
      },
      layout: base.line.layout,
    },
    lineRing: {
      paint: {
        "line-gap-width": lineWidth(knobs),
        "line-width": ringWidth,
        "line-color": color,
        "line-opacity": ringOpacity,
      },
      layout: base.line.layout,
    },
    pointHalo: {
      paint: {
        "circle-radius": pointCurve(edge, paint, knobs, selectedWidth),
        "circle-opacity": 0,
        "circle-stroke-width": haloWidth,
        "circle-stroke-color": haloColor,
        "circle-stroke-opacity": haloOpacity,
      },
      layout: base.point.layout,
    },
    pointRing: {
      paint: {
        "circle-radius": pointCurve(edge, paint, knobs),
        "circle-opacity": 0,
        "circle-stroke-width": ringWidth,
        "circle-stroke-color": color,
        "circle-stroke-opacity": ringOpacity,
      },
      layout: base.point.layout,
    },
    selectedPointOnTop: {
      paint: {
        ...base.point.paint,
        "circle-opacity": whenSelected(base.point.paint["circle-opacity"], 0),
        "circle-stroke-opacity": haloOpacity,
      },
      layout: base.point.layout,
    },
  };
}

const OUTSIDE_HIGHLIGHT_OPACITY = 0.15;

// ["zoom"] may only drive a top-level curve, so the fade goes inside its stops
function fadedOutside(opacity: unknown, highlight: unknown): unknown {
  if (Array.isArray(opacity) && opacity[0] === "interpolate") {
    const [operator, interpolation, input, ...stops] = opacity;
    return [
      operator,
      interpolation,
      input,
      ...stops.map((stop, i) => (i % 2 === 0 ? stop : fadedOutside(stop, highlight))),
    ];
  }
  return ["*", opacity, ["case", highlight, 1, OUTSIDE_HIGHLIGHT_OPACITY]];
}

export function fadeOutsideHighlight(
  paint: Record<string, unknown>,
  opacityKeys: string[],
  highlight: unknown
): Record<string, unknown> {
  if (!highlight) return paint;
  return {
    ...paint,
    ...Object.fromEntries(
      opacityKeys.map((key) => [key, fadedOutside(paint[key] ?? 1, highlight)])
    ),
  };
}

export function buildDatasetLayers(
  profile: GeometryProfile,
  paint: PaintSource,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS,
  markersShown = false
) {
  const outline = polygonOutline(profile, knobs, markersShown);
  const look = pointLook(profile.pointsPerKm2, knobs);
  const polygon = buildPolygonLayers(outline, paint, knobs);
  const line = buildLineLayer(paint, knobs);
  const point = buildPointLayer(look, paint, knobs);
  const highlight = buildHighlightLayers(
    { polygonFill: polygon.fill, polygonOutline: polygon.outline, line, point },
    outline,
    look,
    paint,
    knobs
  );
  return { polygon, line, point, highlight };
}

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const TILE_SIZE_PX = 512;

// Calibrated on the gallery datasets: a marker crowds any other within twice its size
const MARKER_REACH = 2;

// Infinity when the widest cell already has room, null when even the smallest is crowded
function roomyCellSizeM(stored: CellOverlap, maxShare: number): number | null {
  const overlap = [...stored].sort(([a], [b]) => b - a);
  const roomy = overlap.findIndex(([, share]) => share <= maxShare);
  if (roomy < 0) return null;
  if (roomy === 0) return Infinity;
  const [size, share] = overlap[roomy];
  const [widerSize, widerShare] = overlap[roomy - 1];
  const along = (widerShare - maxShare) / (widerShare - share);
  return widerSize * (size / widerSize) ** along;
}

export function markerSizePx(marker: MapStyleKnobs["marker"]) {
  return 2 * (marker.radius + marker.ringWidth + marker.padding);
}

export function markerStartZoom(
  profile: GeometryProfile,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): number | null {
  const { marker } = knobs;
  if (!profile.cellOverlap || profile.latitude === undefined) return null;
  const meanAreaM2 = (profile.meanAreaKm2 ?? 0) * 1_000_000;
  if (profile.polygonsAreMainKind && meanAreaM2 >= marker.largeAreaM2) return null;
  const cellSizeM = roomyCellSizeM(profile.cellOverlap, marker.maxCrowdedShare);
  if (cellSizeM === null) return null;
  const reachPx = MARKER_REACH * markerSizePx(marker);
  const metresPerPxAtZ0 =
    (EARTH_CIRCUMFERENCE_M * Math.cos(profile.latitude * (Math.PI / 180))) /
    TILE_SIZE_PX;
  const zoom = Math.log2((reachPx * metresPerPxAtZ0) / cellSizeM);
  return zoom > marker.latestZoom ? null : Math.max(marker.earliestZoom, zoom);
}

export const MARKER_RING_IMAGE = "marker-ring";
export const MARKER_HOVER_RING_IMAGE = "marker-hover-ring";

export function markerImageName(templateId: string, discColor: string) {
  return `marker-${templateId}-${discColor}`;
}

export function hollowMarkerImageName(templateId: string) {
  return `marker-${templateId}-hollow`;
}

function wcagLuminance(hexColor: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hexColor.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

// A little past equal contrast, so mid-tones (reds, greens, blues) keep the white icon
const LIGHT_DISC_LUMINANCE = 0.3;

export function markerGlyphColor(discColor: string, knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS) {
  return wcagLuminance(discColor) > LIGHT_DISC_LUMINANCE ? knobs.highlight.color : "#ffffff";
}

export function markerDiscColors(
  theme: CuratedTheme | null,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
) {
  return theme
    ? [...new Set([...theme.colorMap.values(), PALETTES.categorical.other])]
    : [...new Set(Object.values(knobs.colors))];
}

function mapAgeValues<T, U>(values: AgeCategoryValues<T>, map: (value: T) => U) {
  return Object.fromEntries(
    AGE_CATEGORY_ORDER.map((category) => [category, map(values[category])])
  ) as AgeCategoryValues<U>;
}

// Every feature keeps its marker and close ones overlap: hiding them on collision would mix icons and dots
export function buildMarkerLayers(
  startZoom: number,
  templateId: string,
  { theme, ageClockS }: PaintSource,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): Record<"marker" | "markerHoverRing" | "markerRing", LayerStyle> {
  const image = (color: string) => markerImageName(templateId, color);
  const placement = {
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
  };
  // No fade in: a half-shown marker over its dot would mix icons and dots
  return {
    marker: {
      minzoom: startZoom,
      layout: {
        ...placement,
        "icon-image": theme
          ? whenTagMissing(
              theme,
              hollowMarkerImageName(templateId),
              buildCuratedValueExpression(theme, image)
            )
          : ageStep(mapAgeValues(knobs.colors, image), ageClockS),
        "symbol-sort-key": theme ? untaggedBelow(theme) : ageSortKey(ageClockS),
      },
      paint: {},
    },
    markerHoverRing: {
      minzoom: startZoom,
      layout: { ...placement, "icon-image": MARKER_HOVER_RING_IMAGE },
      paint: { "icon-opacity": whenSelected(0, ["case", HOVERED, 1, 0]) },
    },
    markerRing: {
      minzoom: startZoom,
      layout: { ...placement, "icon-image": MARKER_RING_IMAGE },
      paint: { "icon-opacity": whenSelected(1, 0) },
    },
  };
}

function buildBoundaryStyle(knobs: MapStyleKnobs) {
  return {
    "line-color": knobs.boundary.color,
    "line-width": knobs.boundary.width,
    "line-dasharray": [3, 3],
    "line-opacity": knobs.boundary.opacity,
  };
}

export const BOUNDARY_STYLE = buildBoundaryStyle(DEFAULT_STYLE_KNOBS);
